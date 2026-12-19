package users

import (
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/auth"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/usersdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

// Deps are the shared platform dependencies required by the users module.
type Deps struct {
	Pool     *pgxpool.Pool
	Queries  *usersdb.Queries
	Redis    *goredis.Client
	Sessions *auth.Sessions
	Config   config.Config
	Logger   *slog.Logger
}

type handlers struct {
	deps Deps
	q    *usersdb.Queries
}

// RegisterRoutes mounts the authenticated personalization endpoints on r.
func RegisterRoutes(r chi.Router, deps Deps) {
	if deps.Queries == nil {
		deps.Queries = usersdb.New(deps.Pool)
	}
	if deps.Sessions == nil {
		deps.Sessions = auth.NewSessions(deps.Pool, deps.Redis)
	}
	h := &handlers{deps: deps, q: deps.Queries}

	r.Route("/api/v1/me", func(r chi.Router) {
		r.Use(deps.Sessions.RequireAuth)
		r.Get("/favorites", h.getFavorites)
		r.Put("/favorites", h.putFavorites)
		r.Get("/leagues", h.getLeagues)
		r.Put("/leagues", h.putLeagues)
		r.Get("/pins", h.getPins)
		r.Post("/pins/{matchId}", h.pinMatch)
		r.Delete("/pins/{matchId}", h.unpinMatch)
		r.Patch("/preferences", h.patchPreferences)
	})
	r.Get("/api/v1/teams/recommendations", h.getTeamRecommendations)
}

type teamIDs struct {
	TeamIDs []string `json:"team_ids"`
}

type matchIDs struct {
	MatchIDs []string `json:"match_ids"`
}

type authResponse struct {
	User *auth.User `json:"user"`
}

func userID(r *http.Request) (string, bool) {
	u, ok := auth.UserFrom(r.Context())
	if !ok {
		return "", false
	}
	return u.ID, true
}

func (h *handlers) getFavorites(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	teams, err := h.q.ListFavoriteTeamIDs(r.Context(), u)
	if err != nil {
		h.serverError(w, "list_favorites", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, teamIDs{TeamIDs: teams})
}

func (h *handlers) putFavorites(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	var req teamIDs
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Body JSON tidak valid.")
		return
	}

	tx, err := h.deps.Pool.Begin(r.Context())
	if err != nil {
		h.serverError(w, "begin_tx", err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	q := usersdb.New(tx)
	if err := q.DeleteFavoriteTeams(r.Context(), u); err != nil {
		h.serverError(w, "delete_favorites", err)
		return
	}
	if len(req.TeamIDs) > 0 {
		if err := q.AddFavoriteTeams(r.Context(), usersdb.AddFavoriteTeamsParams{UserID: u, TeamIds: req.TeamIDs}); err != nil {
			h.serverError(w, "add_favorites", err)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		h.serverError(w, "commit_favorites", err)
		return
	}
	teams, err := h.q.ListFavoriteTeamIDs(r.Context(), u)
	if err != nil {
		h.serverError(w, "list_favorites", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, teamIDs{TeamIDs: teams})
}

func (h *handlers) getPins(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	pins, err := h.q.ListPinnedMatchIDs(r.Context(), u)
	if err != nil {
		h.serverError(w, "list_pins", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, matchIDs{MatchIDs: pins})
}

func (h *handlers) pinMatch(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	if err := h.q.PinMatch(r.Context(), usersdb.PinMatchParams{UserID: u, MatchID: chi.URLParam(r, "matchId")}); err != nil {
		h.serverError(w, "pin_match", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handlers) unpinMatch(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	if err := h.q.UnpinMatch(r.Context(), usersdb.UnpinMatchParams{UserID: u, MatchID: chi.URLParam(r, "matchId")}); err != nil {
		h.serverError(w, "unpin_match", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handlers) patchPreferences(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(r)
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	u, err := authUserUUID(id)
	if err != nil {
		h.serverError(w, "parse_user_id", err)
		return
	}
	var req struct {
		SpoilerFreeDefault *bool `json:"spoiler_free_default"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Body JSON tidak valid.")
		return
	}
	if req.SpoilerFreeDefault == nil {
		httpx.WriteError(w, http.StatusUnprocessableEntity, "validation_failed", "spoiler_free_default wajib diisi.")
		return
	}
	row, err := h.q.UpdateSpoilerFreeDefault(r.Context(), usersdb.UpdateSpoilerFreeDefaultParams{
		ID:                 u,
		SpoilerFreeDefault: *req.SpoilerFreeDefault,
	})
	if err != nil {
		h.serverError(w, "update_preferences", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, authResponse{User: &auth.User{
		ID:                 row.ID.String(),
		Email:              row.Email,
		Name:               row.Name,
		Role:               row.Role,
		SpoilerFreeDefault: row.SpoilerFreeDefault,
	}})
}

func (h *handlers) serverError(w http.ResponseWriter, op string, err error) {
	if h.deps.Logger != nil {
		h.deps.Logger.Error("users_error", "op", op, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Terjadi kesalahan pada server.")
}

func authUserUUID(id string) (uuid.UUID, error) { return uuid.Parse(id) }
