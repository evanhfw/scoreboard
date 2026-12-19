package auth

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"net/mail"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/authdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

const oauthStateCookie = "pp_oauth_state"

// Deps are the shared platform dependencies required by the auth module.
type Deps struct {
	Sender   EmailSender
	Pool     *pgxpool.Pool
	Queries  *authdb.Queries
	Redis    *goredis.Client
	Sessions *Sessions
	Config   config.Config
	Logger   *slog.Logger
}

type handlers struct {
	deps Deps
	q    *authdb.Queries
}

// RegisterRoutes mounts the auth endpoints on r.
func RegisterRoutes(r chi.Router, deps Deps) {
	if deps.Queries == nil {
		deps.Queries = authdb.New(deps.Pool)
	}
	if deps.Sessions == nil {
		deps.Sessions = NewSessions(deps.Pool, deps.Redis)
	}
	if deps.Sender == nil && deps.Config.BrevoAPIKey != "" {
		deps.Sender = brevoSender{deps.Config.BrevoAPIKey, deps.Config.EmailFrom}
	}
	h := &handlers{deps: deps, q: deps.Queries}

	r.Route("/api/v1/auth", func(r chi.Router) {
		r.Post("/otp/request", h.requestOTP)
		r.Post("/otp/verify", h.verifyOTP)
		r.Post("/signout", h.signout)
		r.Get("/oauth/{provider}", h.oauthStart)
		r.Get("/oauth/{provider}/callback", h.oauthCallback)
		r.With(deps.Sessions.RequireAuth).Get("/me", h.me)
	})
}

type authResponse struct {
	User      *User `json:"user"`
	IsNewUser bool  `json:"is_new_user,omitempty"`
}

func (h *handlers) signout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(CookieName); err == nil && c.Value != "" {
		if err := h.deps.Sessions.Delete(r.Context(), c.Value); err != nil {
			h.serverError(w, "delete_session", err)
			return
		}
	}
	ClearSessionCookie(w, h.deps.Config.CookieSecure)
	w.WriteHeader(http.StatusNoContent)
}

func (h *handlers) me(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFrom(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, authResponse{User: user})
}

func (h *handlers) startSession(w http.ResponseWriter, r *http.Request, user *User) error {
	id, err := user.UUID()
	if err != nil {
		return err
	}
	token, err := h.deps.Sessions.Create(r.Context(), id, DefaultSessionTTL)
	if err != nil {
		return err
	}
	SetSessionCookie(w, token, h.deps.Config.CookieSecure, DefaultSessionTTL)
	return nil
}

func (h *handlers) serverError(w http.ResponseWriter, op string, err error) {
	if h.deps.Logger != nil {
		h.deps.Logger.Error("auth_error", "op", op, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Terjadi kesalahan pada server.")
}

func normalizeEmail(email string) string { return strings.ToLower(strings.TrimSpace(email)) }

func validEmail(email string) bool {
	if email == "" {
		return false
	}
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}

func randomState() (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw), nil
}

func (h *handlers) redirectURL(provider string) string {
	return strings.TrimRight(h.deps.Config.AppURL, "/") + "/api/v1/auth/oauth/" + provider + "/callback"
}

func (h *handlers) oauthStart(w http.ResponseWriter, r *http.Request) {
	provider, err := h.provider(chi.URLParam(r, "provider"))
	if err != nil {
		http.Redirect(w, r, "/signin?oauthError=1", http.StatusFound)
		return
	}
	state, err := randomState()
	if err != nil {
		h.serverError(w, "oauth_state", err)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name:     oauthStateCookie,
		Value:    state,
		Path:     "/api/v1/auth/oauth",
		MaxAge:   600,
		HttpOnly: true,
		Secure:   h.deps.Config.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
	http.Redirect(w, r, provider.config.AuthCodeURL(state), http.StatusFound)
}

func (h *handlers) oauthCallback(w http.ResponseWriter, r *http.Request) {
	providerName := chi.URLParam(r, "provider")
	provider, err := h.provider(providerName)
	if err != nil {
		http.Redirect(w, r, "/signin?oauthError=1", http.StatusFound)
		return
	}
	state := r.URL.Query().Get("state")
	cookie, cerr := r.Cookie(oauthStateCookie)
	if state == "" || cerr != nil || subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(state)) != 1 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_state", "State OAuth tidak valid atau kedaluwarsa.")
		return
	}
	h.clearOAuthState(w)
	code := r.URL.Query().Get("code")
	if code == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_code", "Kode OAuth tidak ditemukan.")
		return
	}
	token, err := provider.config.Exchange(r.Context(), code)
	if err != nil {
		http.Redirect(w, r, "/signin?oauthError=1", http.StatusFound)
		return
	}
	profile, err := provider.profile(r.Context(), provider.config.Client(r.Context(), token))
	if err != nil {
		http.Redirect(w, r, "/signin?useEmail=1", http.StatusFound)
		return
	}
	user, isNew, err := h.upsertOAuthUser(r.Context(), providerName, profile)
	if err != nil {
		h.serverError(w, "oauth_upsert_user", err)
		return
	}
	if err := h.startSession(w, r, user); err != nil {
		h.serverError(w, "create_session", err)
		return
	}
	dest := "/matches"
	if isNew {
		dest = "/onboarding"
	}
	http.Redirect(w, r, dest, http.StatusFound)
}

func (h *handlers) clearOAuthState(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     oauthStateCookie,
		Value:    "",
		Path:     "/api/v1/auth/oauth",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.deps.Config.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (h *handlers) upsertOAuthUser(ctx context.Context, provider string, profile oauthProfile) (*User, bool, error) {
	lookup := func() (*User, error) {
		row, err := h.q.GetUserByOAuth(ctx, authdb.GetUserByOAuthParams{
			Provider:       provider,
			ProviderUserID: profile.ID,
		})
		if err != nil {
			return nil, err
		}
		return &User{ID: row.ID.String(), Email: row.Email, Name: row.Name, Role: row.Role, SpoilerFreeDefault: row.SpoilerFreeDefault}, nil
	}

	user, err := lookup()
	if err == nil {
		return user, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, false, err
	}

	user, isNew, err := h.emailUser(ctx, normalizeEmail(profile.Email), profile.Name)
	if err != nil {
		return nil, false, err
	}
	userID, err := user.UUID()
	if err != nil {
		return nil, false, err
	}
	if err := h.q.LinkOAuthAccount(ctx, authdb.LinkOAuthAccountParams{
		Provider:       provider,
		ProviderUserID: profile.ID,
		UserID:         userID,
	}); err != nil {
		return nil, false, err
	}
	// Re-read so a concurrent callback that won the link race resolves to one user.
	resolved, err := lookup()
	return resolved, isNew, err
}

func (h *handlers) emailUser(ctx context.Context, email, name string) (*User, bool, error) {
	if strings.TrimSpace(name) == "" {
		name = "Pengguna"
	}
	row, err := h.q.GetUserByEmail(ctx, email)
	if errors.Is(err, pgx.ErrNoRows) {
		created, e := h.q.CreateUser(ctx, authdb.CreateUserParams{Email: email, Name: name})
		if e == nil {
			return &User{ID: created.ID.String(), Email: created.Email, Name: created.Name, Role: created.Role, SpoilerFreeDefault: created.SpoilerFreeDefault}, true, nil
		}
		if !errors.Is(e, pgx.ErrNoRows) {
			return nil, false, e
		}
		row, err = h.q.GetUserByEmail(ctx, email)
	}
	if err != nil {
		return nil, false, err
	}
	return &User{ID: row.ID.String(), Email: row.Email, Name: row.Name, Role: row.Role, SpoilerFreeDefault: row.SpoilerFreeDefault}, false, nil
}
