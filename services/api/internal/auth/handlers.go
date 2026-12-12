package auth

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/pitchpulse/api/internal/platform/config"
	"github.com/pitchpulse/api/internal/platform/db/authdb"
	"github.com/pitchpulse/api/internal/platform/httpx"
	"log/slog"
)

const oauthStateCookie = "pp_oauth_state"

// Deps are the shared platform dependencies required by the auth module.
type Deps struct {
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
	h := &handlers{deps: deps, q: deps.Queries}

	r.Route("/api/v1/auth", func(r chi.Router) {
		r.Post("/signup", h.signup)
		r.Post("/signin", h.signin)
		r.Post("/signout", h.signout)
		r.Get("/oauth/{provider}", h.oauthStart)
		r.Get("/oauth/{provider}/callback", h.oauthCallback)
		r.With(deps.Sessions.RequireAuth).Get("/me", h.me)
	})
}

type authResponse struct {
	User *User `json:"user"`
}

type signupRequest struct {
	Email           string   `json:"email"`
	Password        string   `json:"password"`
	Name            string   `json:"name"`
	FavoriteTeamIDs []string `json:"favorite_team_ids"`
}

type signinRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *handlers) signup(w http.ResponseWriter, r *http.Request) {
	var req signupRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Body JSON tidak valid.")
		return
	}
	email := normalizeEmail(req.Email)
	name := strings.TrimSpace(req.Name)
	if !validEmail(email) {
		httpx.WriteError(w, http.StatusUnprocessableEntity, "invalid_email", "Alamat email tidak valid.")
		return
	}
	if len(req.Password) < 8 {
		httpx.WriteError(w, http.StatusUnprocessableEntity, "weak_password", "Password minimal 8 karakter.")
		return
	}
	if name == "" {
		httpx.WriteError(w, http.StatusUnprocessableEntity, "invalid_name", "Nama wajib diisi.")
		return
	}
	hash, err := hashPassword(req.Password)
	if err != nil {
		h.serverError(w, "hash_password", err)
		return
	}
	row, err := h.q.CreateUser(r.Context(), authdb.CreateUserParams{
		Email:        email,
		PasswordHash: hash,
		Name:         name,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusConflict, "email_taken", "Email sudah terdaftar.")
		return
	}
	if err != nil {
		h.serverError(w, "create_user", err)
		return
	}
	if len(req.FavoriteTeamIDs) > 0 {
		if err := h.q.AddFavoriteTeams(r.Context(), authdb.AddFavoriteTeamsParams{
			UserID:  row.ID,
			TeamIds: req.FavoriteTeamIDs,
		}); err != nil {
			h.serverError(w, "add_favorite_teams", err)
			return
		}
	}
	user := &User{ID: row.ID.String(), Email: row.Email, Name: row.Name, Role: row.Role, SpoilerFreeDefault: row.SpoilerFreeDefault}
	if err := h.startSession(w, r, user); err != nil {
		h.serverError(w, "create_session", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, authResponse{User: user})
}

func (h *handlers) signin(w http.ResponseWriter, r *http.Request) {
	var req signinRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Body JSON tidak valid.")
		return
	}
	row, err := h.q.GetUserByEmail(r.Context(), normalizeEmail(req.Email))
	if errors.Is(err, pgx.ErrNoRows) {
		// Equalize timing with a wrong-password attempt on an existing account.
		verifyPassword(req.Password, dummyPasswordHash)
		httpx.WriteError(w, http.StatusUnauthorized, "invalid_credentials", "Email atau password salah.")
		return
	}
	if err != nil {
		h.serverError(w, "get_user_by_email", err)
		return
	}
	if row.PasswordHash == "" || !verifyPassword(req.Password, row.PasswordHash) {
		if row.PasswordHash == "" {
			verifyPassword(req.Password, dummyPasswordHash)
		}
		httpx.WriteError(w, http.StatusUnauthorized, "invalid_credentials", "Email atau password salah.")
		return
	}
	user := &User{ID: row.ID.String(), Email: row.Email, Name: row.Name, Role: row.Role, SpoilerFreeDefault: row.SpoilerFreeDefault}
	if err := h.startSession(w, r, user); err != nil {
		h.serverError(w, "create_session", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, authResponse{User: user})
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
		httpx.WriteError(w, http.StatusBadRequest, "oauth_not_configured", "Provider OAuth tidak tersedia.")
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
		httpx.WriteError(w, http.StatusBadRequest, "oauth_not_configured", "Provider OAuth tidak tersedia.")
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
		h.serverError(w, "oauth_exchange", err)
		return
	}
	profile, err := provider.profile(r.Context(), provider.config.Client(r.Context(), token))
	if err != nil {
		h.serverError(w, "oauth_profile", err)
		return
	}
	user, err := h.upsertOAuthUser(r.Context(), providerName, profile)
	if err != nil {
		h.serverError(w, "oauth_upsert_user", err)
		return
	}
	if err := h.startSession(w, r, user); err != nil {
		h.serverError(w, "create_session", err)
		return
	}
	http.Redirect(w, r, h.deps.Config.AppURL, http.StatusFound)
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

func (h *handlers) upsertOAuthUser(ctx context.Context, provider string, profile oauthProfile) (*User, error) {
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
		return user, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	email := normalizeEmail(profile.Email)
	var userID uuid.UUID
	if email != "" {
		row, err := h.q.GetUserByEmail(ctx, email)
		switch {
		case err == nil:
			userID = row.ID
		case !errors.Is(err, pgx.ErrNoRows):
			return nil, err
		}
	}
	if userID == uuid.Nil {
		if email == "" {
			email = fmt.Sprintf("%s-%s@users.noreply.pitchpulse", provider, profile.ID)
		}
		name := strings.TrimSpace(profile.Name)
		if name == "" {
			name = "Pengguna"
		}
		row, err := h.q.CreateUser(ctx, authdb.CreateUserParams{Email: email, PasswordHash: "", Name: name})
		if errors.Is(err, pgx.ErrNoRows) {
			existing, gerr := h.q.GetUserByEmail(ctx, email)
			if gerr != nil {
				return nil, gerr
			}
			userID = existing.ID
		} else if err != nil {
			return nil, err
		} else {
			userID = row.ID
		}
	}

	if err := h.q.LinkOAuthAccount(ctx, authdb.LinkOAuthAccountParams{
		Provider:       provider,
		ProviderUserID: profile.ID,
		UserID:         userID,
	}); err != nil {
		return nil, err
	}
	// Re-read so a concurrent callback that won the link race resolves to one user.
	return lookup()
}
