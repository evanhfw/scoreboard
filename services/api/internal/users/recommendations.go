package users

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/pitchpulse/api/internal/platform/httpx"
)

// TeamRecommendation represents a suggested club with a human-readable personalization reason.
type TeamRecommendation struct {
	TeamID    string `json:"team_id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
	LeagueID  string `json:"league_id"`
	LogoURL   string `json:"logo_url,omitempty"`
	Reason    string `json:"reason"`
	Score     int    `json:"score"`
}

type rivalEdge struct {
	TargetName string
	Reason     string
	Weight     int
}

// curatedRivalries maps normalized team name fragments to high-affinity rival/peer clubs.
// Matching by normalized name works across both ESPN numeric team IDs and local demo slugs.
var curatedRivalries = map[string][]rivalEdge{
	"liverpool": {
		{TargetName: "manchester united", Reason: "North-West rival", Weight: 100},
		{TargetName: "arsenal", Reason: "Title contender", Weight: 92},
		{TargetName: "manchester city", Reason: "Modern title rivalry", Weight: 90},
		{TargetName: "everton", Reason: "Merseyside derby", Weight: 88},
		{TargetName: "chelsea", Reason: "Big Six clash", Weight: 80},
	},
	"arsenal": {
		{TargetName: "tottenham", Reason: "North London derby", Weight: 100},
		{TargetName: "chelsea", Reason: "London derby", Weight: 92},
		{TargetName: "liverpool", Reason: "Title contender", Weight: 90},
		{TargetName: "manchester city", Reason: "Title race rival", Weight: 88},
		{TargetName: "manchester united", Reason: "Classic EPL rivalry", Weight: 82},
	},
	"manchester united": {
		{TargetName: "liverpool", Reason: "North-West rival", Weight: 100},
		{TargetName: "manchester city", Reason: "Manchester derby", Weight: 98},
		{TargetName: "arsenal", Reason: "Classic EPL rivalry", Weight: 88},
		{TargetName: "chelsea", Reason: "Big Six clash", Weight: 82},
		{TargetName: "tottenham", Reason: "Big Six clash", Weight: 78},
	},
	"manchester city": {
		{TargetName: "manchester united", Reason: "Manchester derby", Weight: 100},
		{TargetName: "liverpool", Reason: "Modern title rivalry", Weight: 95},
		{TargetName: "arsenal", Reason: "Title race rival", Weight: 92},
		{TargetName: "chelsea", Reason: "Big Six clash", Weight: 82},
	},
	"chelsea": {
		{TargetName: "arsenal", Reason: "London derby", Weight: 98},
		{TargetName: "tottenham", Reason: "London derby", Weight: 94},
		{TargetName: "liverpool", Reason: "Big Six clash", Weight: 86},
		{TargetName: "manchester united", Reason: "Big Six clash", Weight: 82},
	},
	"tottenham": {
		{TargetName: "arsenal", Reason: "North London derby", Weight: 100},
		{TargetName: "chelsea", Reason: "London derby", Weight: 94},
		{TargetName: "manchester united", Reason: "Big Six clash", Weight: 80},
		{TargetName: "liverpool", Reason: "Big Six clash", Weight: 78},
	},
	"real madrid": {
		{TargetName: "barcelona", Reason: "El Clásico rival", Weight: 100},
		{TargetName: "atlético", Reason: "Madrid derby", Weight: 95},
		{TargetName: "atletico", Reason: "Madrid derby", Weight: 95},
		{TargetName: "bayern", Reason: "European classic", Weight: 84},
		{TargetName: "manchester city", Reason: "UCL knockout rival", Weight: 82},
	},
	"barcelona": {
		{TargetName: "real madrid", Reason: "El Clásico rival", Weight: 100},
		{TargetName: "atlético", Reason: "La Liga title rival", Weight: 90},
		{TargetName: "atletico", Reason: "La Liga title rival", Weight: 90},
		{TargetName: "paris saint-germain", Reason: "UCL rivalry", Weight: 84},
	},
	"atlético": {
		{TargetName: "real madrid", Reason: "Madrid derby", Weight: 100},
		{TargetName: "barcelona", Reason: "La Liga title rival", Weight: 92},
	},
	"inter": {
		{TargetName: "ac milan", Reason: "Derby della Madonnina", Weight: 100},
		{TargetName: "juventus", Reason: "Derby d'Italia", Weight: 96},
		{TargetName: "napoli", Reason: "Scudetto contender", Weight: 86},
	},
	"ac milan": {
		{TargetName: "inter", Reason: "Derby della Madonnina", Weight: 100},
		{TargetName: "juventus", Reason: "Serie A classic", Weight: 92},
		{TargetName: "napoli", Reason: "Top 4 rival", Weight: 84},
	},
	"juventus": {
		{TargetName: "inter", Reason: "Derby d'Italia", Weight: 100},
		{TargetName: "ac milan", Reason: "Serie A classic", Weight: 94},
		{TargetName: "napoli", Reason: "Serie A rival", Weight: 86},
	},
	"persib": {
		{TargetName: "persija", Reason: "Super Derby Indonesia", Weight: 100},
		{TargetName: "persebaya", Reason: "Liga Super Indonesia rival", Weight: 88},
		{TargetName: "bali united", Reason: "Title contender", Weight: 84},
	},
	"persija": {
		{TargetName: "persib", Reason: "Super Derby Indonesia", Weight: 100},
		{TargetName: "persebaya", Reason: "Classic Indonesian clash", Weight: 90},
		{TargetName: "arema", Reason: "Liga Super Indonesia rival", Weight: 84},
	},
	"bayern": {
		{TargetName: "paris saint-germain", Reason: "UCL contender", Weight: 92},
		{TargetName: "real madrid", Reason: "European classic", Weight: 90},
		{TargetName: "dortmund", Reason: "Der Klassiker", Weight: 100},
	},
	"paris saint-germain": {
		{TargetName: "barcelona", Reason: "UCL rivalry", Weight: 92},
		{TargetName: "bayern", Reason: "UCL contender", Weight: 90},
		{TargetName: "real madrid", Reason: "UCL contender", Weight: 88},
	},
}

type teamCandidate struct {
	ID        string
	Name      string
	ShortName string
	LeagueID  string
	LogoURL   string
}

func rankTeamRecommendations(
	allTeams []teamCandidate,
	selectedIDs []string,
	leagueIDs []string,
	limit int,
) []TeamRecommendation {
	if limit <= 0 || limit > 20 {
		limit = 8
	}

	selectedSet := make(map[string]struct{}, len(selectedIDs))
	for _, id := range selectedIDs {
		if id != "" {
			selectedSet[id] = struct{}{}
		}
	}
	leagueSet := make(map[string]struct{}, len(leagueIDs))
	for _, id := range leagueIDs {
		if id != "" {
			leagueSet[id] = struct{}{}
		}
	}

	selectedTeams := make([]teamCandidate, 0, len(selectedSet))
	for _, t := range allTeams {
		if _, ok := selectedSet[t.ID]; ok {
			selectedTeams = append(selectedTeams, t)
		}
	}

	scored := make(map[string]TeamRecommendation)
	addScore := func(t teamCandidate, delta int, reason string) {
		if _, already := selectedSet[t.ID]; already {
			return
		}
		cur, exists := scored[t.ID]
		if !exists {
			scored[t.ID] = TeamRecommendation{
				TeamID:    t.ID,
				Name:      t.Name,
				ShortName: t.ShortName,
				LeagueID:  t.LeagueID,
				LogoURL:   t.LogoURL,
				Reason:    reason,
				Score:     delta,
			}
			return
		}
		cur.Score += delta
		if delta >= 80 && cur.Reason == "" {
			cur.Reason = reason
		}
		scored[t.ID] = cur
	}

	// 1. Curated rivalry edges from selected clubs.
	for _, sel := range selectedTeams {
		selNorm := strings.ToLower(sel.Name)
		for key, edges := range curatedRivalries {
			if !strings.Contains(selNorm, key) {
				continue
			}
			for _, edge := range edges {
				for _, cand := range allTeams {
					if strings.Contains(strings.ToLower(cand.Name), edge.TargetName) {
						addScore(cand, edge.Weight, edge.Reason)
					}
				}
			}
		}
	}

	// 2. Same-league peers of selected clubs or followed leagues.
	selectedLeagues := make(map[string]struct{}, len(selectedTeams))
	for _, sel := range selectedTeams {
		selectedLeagues[sel.LeagueID] = struct{}{}
	}
	for _, cand := range allTeams {
		if _, inSelLeague := selectedLeagues[cand.LeagueID]; inSelLeague {
			addScore(cand, 35, "Same league")
		} else if _, inFollowed := leagueSet[cand.LeagueID]; inFollowed {
			addScore(cand, 20, "From your leagues")
		}
	}

	out := make([]TeamRecommendation, 0, len(scored))
	for _, rec := range scored {
		out = append(out, rec)
	}
	// Deterministic sort by Score DESC, Name ASC.
	for i := 0; i < len(out); i++ {
		for j := i + 1; j < len(out); j++ {
			if out[j].Score > out[i].Score || (out[j].Score == out[i].Score && out[j].Name < out[i].Name) {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func (h *handlers) getTeamRecommendations(w http.ResponseWriter, r *http.Request) {
	splitCSV := func(raw string) []string {
		if strings.TrimSpace(raw) == "" {
			return nil
		}
		parts := strings.Split(raw, ",")
		out := make([]string, 0, len(parts))
		for _, p := range parts {
			if s := strings.TrimSpace(p); s != "" {
				out = append(out, s)
			}
		}
		return out
	}

	teamIDs := splitCSV(r.URL.Query().Get("team_ids"))
	leagueIDs := splitCSV(r.URL.Query().Get("league_ids"))
	limit := 8
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 20 {
			limit = n
		}
	}

	rows, err := h.deps.Pool.Query(r.Context(),
		`SELECT id, name, short_name, league_id, logo_url FROM teams ORDER BY name`,
	)
	if err != nil {
		h.serverError(w, "list_teams_for_recommendations", err)
		return
	}
	defer rows.Close()

	all := make([]teamCandidate, 0, 64)
	for rows.Next() {
		var c teamCandidate
		if err := rows.Scan(&c.ID, &c.Name, &c.ShortName, &c.LeagueID, &c.LogoURL); err != nil {
			h.serverError(w, "scan_team_candidate", err)
			return
		}
		all = append(all, c)
	}
	if err := rows.Err(); err != nil {
		h.serverError(w, "iter_team_candidates", err)
		return
	}

	recs := rankTeamRecommendations(all, teamIDs, leagueIDs, limit)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"recommendations": recs,
	})
}
