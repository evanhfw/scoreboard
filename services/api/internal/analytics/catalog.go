package analytics

import (
	"errors"
	"net/http"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func (h *handler) leagues(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), "SELECT id,name,broadcast_label FROM leagues WHERE is_active ORDER BY name")
	if err != nil {
		httpx.WriteError(w, 500, "db_error", "failed to load leagues")
		return
	}
	leagues, err := pgx.CollectRows(rows, pgx.RowToStructByPos[leagueRef])
	if err != nil {
		httpx.WriteError(w, 500, "db_error", "failed to read leagues")
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"leagues": leagues})
}

type squadPlayer struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Position string `json:"position"`
	Jersey   int    `json:"jersey_number"`
	Goals    int    `json:"goals"`
	Assists  int    `json:"assists"`
}

func (h *handler) squad(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	team, err := h.q.GetTeam(ctx, chi.URLParam(r, "id"))
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, 404, "not_found", "team not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, 500, "db_error", "failed to load team")
		return
	}
	var refreshErr error
	if h.poller != nil {
		refreshErr = h.poller.RefreshRoster(ctx, team.LeagueID, team.ID)
	}
	rows, err := h.pool.Query(ctx, "SELECT id,name,position,jersey_number,goals,assists FROM players WHERE team_id=$1 ORDER BY NULLIF(jersey_number,0),name", team.ID)
	if err != nil {
		httpx.WriteError(w, 500, "db_error", "failed to load players")
		return
	}
	players, err := pgx.CollectRows(rows, pgx.RowToStructByPos[squadPlayer])
	if err != nil {
		httpx.WriteError(w, 500, "db_error", "failed to read players")
		return
	}
	if refreshErr != nil && len(players) == 0 {
		httpx.WriteError(w, 503, "roster_unavailable", "Squad unavailable from ESPN")
		return
	}
	httpx.WriteJSON(w, 200, map[string]any{"players": players})
}
