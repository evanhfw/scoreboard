package auth

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/authdb"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/redis/go-redis/v9"
)

type testDB struct{ authdb.DBTX }

func (testDB) Exec(context.Context, string, ...any) (pgconn.CommandTag, error) {
	return pgconn.CommandTag{}, nil
}
func (testDB) QueryRow(_ context.Context, query string, _ ...any) pgx.Row {
	return testUser{missing: strings.Contains(query, "GetUserByEmail")}
}

type testUser struct{ missing bool }

func (row testUser) Scan(dst ...any) error {
	if row.missing {
		return pgx.ErrNoRows
	}
	*dst[0].(*uuid.UUID) = uuid.New()
	*dst[1].(*string) = "user@example.com"
	return nil
}

type inbox struct {
	code string
	err  error
}

func (i *inbox) SendOTP(_ context.Context, email, code string) error {
	if email != "user@example.com" || len(code) != 6 {
		return errors.New("unexpected recipient or code")
	}
	i.code = code
	return i.err
}

func TestPasswordless(t *testing.T) {
	server := miniredis.RunT(t)
	db := redis.NewClient(&redis.Options{Addr: server.Addr()})
	defer func() { _ = db.Close() }()
	mail := &inbox{}
	router := chi.NewRouter()
	q := authdb.New(testDB{})
	RegisterRoutes(router, Deps{Redis: db, Sender: mail, Queries: q, Sessions: &Sessions{q: q}, Config: config.Config{SessionSecret: strings.Repeat("s", 64)}})
	post := func(path, code string, status int) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/"+path, strings.NewReader(`{"email":"User@example.com","code":"`+code+`"}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s: got %d want %d: %s", path, rec.Code, status, rec.Body.String())
		}
		if status == 200 && !strings.Contains(rec.Header().Get("Set-Cookie"), CookieName+"=") {
			t.Fatal("missing session")
		}
	}
	post("signin", "", 404)
	post("signup", "", 404)
	post("otp/request", "", 204)
	post("otp/request", "", 429)
	post("otp/verify", mail.code, 200)
	post("otp/verify", mail.code, 401)
	server.FastForward(time.Minute)
	post("otp/request", "", 204)
	wrong := "000000"
	if mail.code == wrong {
		wrong = "111111"
	}
	for i := 0; i < 5; i++ {
		post("otp/verify", wrong, 401)
	}
	post("otp/verify", mail.code, 401)
	server.FastForward(time.Minute)
	post("otp/request", "", 204)
	server.FastForward(5 * time.Minute)
	post("otp/verify", mail.code, 401)
	mail.err = errors.New("delivery failed")
	post("otp/request", "", 503)
	post("otp/verify", mail.code, 401)
	server.FastForward(time.Minute)
	mail.err = nil
	post("otp/request", "", 204)
	server.FastForward(time.Minute)
	post("otp/request", "", 429)
}

type profileTransport string

func (body profileTransport) RoundTrip(*http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(body)))}, nil
}

func TestGoogleEmailOwnership(t *testing.T) {
	for _, tc := range []struct {
		profile string
		ok      bool
	}{
		{`{"sub":"1","email":"a@gmail.com","email_verified":true}`, true},
		{`{"sub":"1","email":"a@gmail.com","email_verified":false}`, false},
		{`{"sub":"1","email":"a@example.com","email_verified":true}`, false},
		{`{"sub":"1","email":"a@example.com","hd":"example.com","email_verified":true}`, true},
	} {
		_, err := fetchGoogleProfile(context.Background(), &http.Client{Transport: profileTransport(tc.profile)})
		if (err == nil) != tc.ok {
			t.Errorf("unexpected profile result for %s: %v", tc.profile, err)
		}
	}
}
