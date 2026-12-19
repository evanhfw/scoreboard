package auth

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/authdb"
)

// CookieName is the HttpOnly session cookie shared by all auth flows.
const CookieName = "pp_session"

// DefaultSessionTTL is the lifetime of a session cookie and row.
const DefaultSessionTTL = 30 * 24 * time.Hour

// ErrUnauthorized means the session token is missing, expired, or unknown.
var ErrUnauthorized = errors.New("unauthorized")

// User is the authenticated principal attached to a request context.
type User struct {
	ID                 string `json:"id"`
	Email              string `json:"email"`
	Name               string `json:"name"`
	Role               string `json:"role"`
	SpoilerFreeDefault bool   `json:"spoiler_free_default"`
}

// IsVIP reports whether the user has the VIP role.
func (u *User) IsVIP() bool { return u != nil && u.Role == "VIP" }

// UUID returns the parsed user id.
func (u *User) UUID() (uuid.UUID, error) { return uuid.Parse(u.ID) }

// Sessions persists session ids in Postgres and caches resolved users in Redis.
type Sessions struct {
	pool *pgxpool.Pool
	rdb  *goredis.Client
	q    *authdb.Queries
}

// NewSessions builds a session store. rdb may be nil to disable caching.
func NewSessions(pool *pgxpool.Pool, rdb *goredis.Client) *Sessions {
	return &Sessions{pool: pool, rdb: rdb, q: authdb.New(pool)}
}

func (s *Sessions) cacheKey(token string) string { return "session:" + token }

// Create inserts a new session and returns the opaque cookie token.
func (s *Sessions) Create(ctx context.Context, userID uuid.UUID, ttl time.Duration) (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("generate session token: %w", err)
	}
	token := hex.EncodeToString(raw)
	expires := time.Now().Add(ttl)
	if err := s.q.CreateSession(ctx, authdb.CreateSessionParams{
		ID:        token,
		UserID:    userID,
		ExpiresAt: expires,
	}); err != nil {
		return "", fmt.Errorf("create session: %w", err)
	}
	if s.rdb != nil {
		// Cache the session id -> user mapping lazily on Lookup; just drop stale key.
		s.rdb.Del(ctx, s.cacheKey(token))
	}
	return token, nil
}

// Delete removes a session row and its cache entry.
func (s *Sessions) Delete(ctx context.Context, token string) error {
	if s.rdb != nil {
		s.rdb.Del(ctx, s.cacheKey(token))
	}
	if err := s.q.DeleteSession(ctx, token); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

// Lookup resolves a token to a user, using Redis as a short-lived cache.
func (s *Sessions) Lookup(ctx context.Context, token string) (*User, error) {
	if token == "" {
		return nil, ErrUnauthorized
	}
	if s.rdb != nil {
		if raw, err := s.rdb.Get(ctx, s.cacheKey(token)).Bytes(); err == nil {
			var u User
			if json.Unmarshal(raw, &u) == nil {
				return &u, nil
			}
		}
	}
	row, err := s.q.GetSessionUser(ctx, token)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUnauthorized
	}
	if err != nil {
		return nil, fmt.Errorf("get session user: %w", err)
	}
	u := &User{
		ID:                 row.ID.String(),
		Email:              row.Email,
		Name:               row.Name,
		Role:               row.Role,
		SpoilerFreeDefault: row.SpoilerFreeDefault,
	}
	if s.rdb != nil {
		if raw, err := json.Marshal(u); err == nil {
			s.rdb.Set(ctx, s.cacheKey(token), raw, 12*time.Hour)
		}
	}
	return u, nil
}

// SetSessionCookie writes the HttpOnly SameSite=Lax session cookie.
func SetSessionCookie(w http.ResponseWriter, token string, secure bool, ttl time.Duration) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(ttl.Seconds()),
	})
}

// ClearSessionCookie expires the session cookie.
func ClearSessionCookie(w http.ResponseWriter, secure bool) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}
