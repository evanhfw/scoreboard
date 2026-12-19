package auth

import (
	"context"
	"net/http"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

type userCtxKey struct{}

// UserFrom returns the authenticated user placed by OptionalAuth/RequireAuth.
func UserFrom(ctx context.Context) (*User, bool) {
	u, ok := ctx.Value(userCtxKey{}).(*User)
	return u, ok
}

// WithUser returns a context carrying the given user (used by handlers and tests).
func WithUser(ctx context.Context, u *User) context.Context {
	return context.WithValue(ctx, userCtxKey{}, u)
}

// OptionalAuth attaches the user when a valid session cookie is present.
func (s *Sessions) OptionalAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(CookieName); err == nil {
			if u, err := s.Lookup(r.Context(), c.Value); err == nil {
				r = r.WithContext(WithUser(r.Context(), u))
			}
		}
		next.ServeHTTP(w, r)
	})
}

// RequireAuth rejects unauthenticated requests with 401.
func (s *Sessions) RequireAuth(next http.Handler) http.Handler {
	return s.OptionalAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := UserFrom(r.Context()); !ok {
			httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
			return
		}
		next.ServeHTTP(w, r)
	}))
}

// RequireVIP rejects non-VIP users with 403.
func (s *Sessions) RequireVIP(next http.Handler) http.Handler {
	return s.RequireAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, _ := UserFrom(r.Context())
		if !u.IsVIP() {
			httpx.WriteError(w, http.StatusForbidden, "vip_required", "Fitur ini hanya untuk member VIP.")
			return
		}
		next.ServeHTTP(w, r)
	}))
}
