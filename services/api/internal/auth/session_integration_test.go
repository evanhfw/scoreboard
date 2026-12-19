//go:build integration

package auth

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/authdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/dbtest"
)

func TestIntegrationSessionUser(t *testing.T) {
	pool := dbtest.Pool(t)
	ctx := context.Background()
	q := authdb.New(pool)

	email := "it-" + uuid.NewString() + "@example.test"
	user, err := q.CreateUser(ctx, authdb.CreateUserParams{
		Email: email,
		Name:  "Integration User",
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, user.ID); err != nil {
			t.Errorf("cleanup user: %v", err)
		}
	})

	sessionID := "it-session-" + uuid.NewString()
	if err := q.CreateSession(ctx, authdb.CreateSessionParams{
		ID:        sessionID,
		UserID:    user.ID,
		ExpiresAt: time.Now().Add(time.Hour),
	}); err != nil {
		t.Fatalf("create session: %v", err)
	}

	got, err := q.GetSessionUser(ctx, sessionID)
	if err != nil {
		t.Fatalf("get session user: %v", err)
	}
	if got.ID != user.ID || got.Email != email || got.Name != "Integration User" || got.Role != "PUBLIC" {
		t.Fatalf("unexpected session user: %+v", got)
	}
}

func TestIntegrationSessionUserExpired(t *testing.T) {
	pool := dbtest.Pool(t)
	ctx := context.Background()
	q := authdb.New(pool)

	email := "it-" + uuid.NewString() + "@example.test"
	user, err := q.CreateUser(ctx, authdb.CreateUserParams{Email: email, Name: "Expired Session User"})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, user.ID); err != nil {
			t.Errorf("cleanup user: %v", err)
		}
	})

	sessionID := "it-session-exp-" + uuid.NewString()
	if err := q.CreateSession(ctx, authdb.CreateSessionParams{
		ID:        sessionID,
		UserID:    user.ID,
		ExpiresAt: time.Now().Add(-time.Hour),
	}); err != nil {
		t.Fatalf("create expired session: %v", err)
	}

	if _, err := q.GetSessionUser(ctx, sessionID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("expired session should be excluded, got err = %v", err)
	}
}
