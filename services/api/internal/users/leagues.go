package users

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

type leagueIDs struct {
	LeagueIDs []string `json:"league_ids"`
}

func sanitizeLeagueIDs(raw []string) []string {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, id := range raw {
		clean := strings.ToLower(strings.TrimSpace(id))
		if clean == "" || len(clean) > 40 {
			continue
		}
		if _, ok := seen[clean]; ok {
			continue
		}
		seen[clean] = struct{}{}
		out = append(out, clean)
	}
	return out
}

func (h *handlers) listFollowedLeagues(ctx context.Context, userID uuid.UUID) ([]string, error) {
	rows, err := h.deps.Pool.Query(ctx,
		`SELECT league_id FROM user_followed_leagues WHERE user_id = $1 ORDER BY created_at`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []string{}
	for rows.Next() {
		var leagueID string
		if err := rows.Scan(&leagueID); err != nil {
			return nil, err
		}
		items = append(items, leagueID)
	}
	return items, rows.Err()
}

func (h *handlers) getLeagues(w http.ResponseWriter, r *http.Request) {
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
	leagues, err := h.listFollowedLeagues(r.Context(), u)
	if err != nil {
		h.serverError(w, "list_followed_leagues", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, leagueIDs{LeagueIDs: leagues})
}

func (h *handlers) putLeagues(w http.ResponseWriter, r *http.Request) {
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
	var req leagueIDs
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Body JSON tidak valid.")
		return
	}
	cleaned := sanitizeLeagueIDs(req.LeagueIDs)

	tx, err := h.deps.Pool.Begin(r.Context())
	if err != nil {
		h.serverError(w, "begin_tx", err)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	if _, err := tx.Exec(r.Context(), `DELETE FROM user_followed_leagues WHERE user_id = $1`, u); err != nil {
		h.serverError(w, "delete_followed_leagues", err)
		return
	}
	if len(cleaned) > 0 {
		if _, err := tx.Exec(r.Context(),
			`INSERT INTO user_followed_leagues (user_id, league_id)
			 SELECT $1, unnest($2::text[])
			 ON CONFLICT DO NOTHING`,
			u, cleaned,
		); err != nil {
			h.serverError(w, "insert_followed_leagues", err)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		h.serverError(w, "commit_followed_leagues", err)
		return
	}

	leagues, err := h.listFollowedLeagues(r.Context(), u)
	if err != nil {
		h.serverError(w, "list_followed_leagues", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, leagueIDs{LeagueIDs: leagues})
}
