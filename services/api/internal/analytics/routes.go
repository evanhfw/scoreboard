package analytics

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/evanhfw/scoreboard/services/api/internal/ingestion"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

// Deps are the shared infrastructure handles needed by the analytics API.
type Deps struct {
	Poller *ingestion.Poller
	Pool   *pgxpool.Pool
}

type handler struct {
	pool   *pgxpool.Pool
	poller *ingestion.Poller
	q      *matchesdb.Queries
}

// RegisterRoutes mounts the standings, leaders, team and player analytics endpoints.
func RegisterRoutes(r chi.Router, deps Deps) {
	h := &handler{pool: deps.Pool, poller: deps.Poller, q: matchesdb.New(deps.Pool)}
	r.Get("/leagues", h.leagues)
	r.Get("/teams/{id}/players", h.squad)
	r.Get("/leagues/{id}/standings", h.standings)
	r.Get("/leagues/{id}/leaders", h.leaders)
	r.Get("/teams/{id}", h.team)
	r.Get("/players/{id}", h.player)
}

type teamRef struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
	LogoURL   string `json:"logo_url"`
}

type leagueRef struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	BroadcastLabel string `json:"broadcast_label,omitempty"`
}

type standingRow struct {
	LeagueID string  `json:"league_id"`
	Season   string  `json:"season"`
	TeamID   string  `json:"team_id"`
	Team     teamRef `json:"team"`
	Rank     int     `json:"rank"`
	Played   int     `json:"played"`
	Won      int     `json:"won"`
	Drawn    int     `json:"drawn"`
	Lost     int     `json:"lost"`
	GF       int     `json:"gf"`
	GA       int     `json:"ga"`
	GD       int     `json:"gd"`
	Points   int     `json:"points"`
	Form     string  `json:"form"`
}

func (h *handler) standings(w http.ResponseWriter, r *http.Request) {
	leagueID := chi.URLParam(r, "id")
	season := strings.TrimSpace(r.URL.Query().Get("season"))
	if season == "" {
		if h.poller != nil {
			if _, err := h.q.GetLeague(r.Context(), leagueID); err == nil {
				_ = h.poller.RefreshLeague(r.Context(), leagueID)
			}
		}
		latest, err := h.q.LatestSeason(r.Context(), leagueID)
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load standings")
			return
		}
		season = latest
	}
	rows, err := h.q.ListStandings(r.Context(), matchesdb.ListStandingsParams{
		LeagueID: leagueID,
		Season:   season,
	})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load standings")
		return
	}
	resp := struct {
		League leagueRef     `json:"league"`
		Season string        `json:"season"`
		Rows   []standingRow `json:"rows"`
	}{
		League: leagueRef{ID: leagueID},
		Season: season,
		Rows:   make([]standingRow, 0, len(rows)),
	}
	if league, err := h.q.GetLeague(r.Context(), leagueID); err == nil {
		resp.League = leagueRef{ID: league.ID, Name: league.Name, BroadcastLabel: league.BroadcastLabel}
	}
	for _, row := range rows {
		resp.Rows = append(resp.Rows, standingRow{
			LeagueID: row.LeagueID,
			Season:   row.Season,
			TeamID:   row.TeamID,
			Team:     teamRef{ID: row.TeamID, Name: row.TeamName, ShortName: row.TeamShortName, LogoURL: row.TeamLogoUrl},
			Rank:     int(row.Rank),
			Played:   int(row.Played),
			Won:      int(row.Won),
			Drawn:    int(row.Drawn),
			Lost:     int(row.Lost),
			GF:       int(row.Gf),
			GA:       int(row.Ga),
			GD:       int(row.Gd),
			Points:   int(row.Points),
			Form:     row.Form,
		})
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

type playerStat struct {
	PlayerID   string `json:"player_id"`
	PlayerName string `json:"player_name"`
	TeamID     string `json:"team_id"`
	TeamName   string `json:"team_name"`
	Value      int    `json:"value"`
}

func (h *handler) leaders(w http.ResponseWriter, r *http.Request) {
	leagueID := chi.URLParam(r, "id")
	scorers, err := h.q.TopScorers(r.Context(), matchesdb.TopScorersParams{LeagueID: leagueID, Limit: 10})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load leaders")
		return
	}
	assists, err := h.q.TopAssists(r.Context(), matchesdb.TopAssistsParams{LeagueID: leagueID, Limit: 10})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load leaders")
		return
	}
	resp := struct {
		LeagueID string       `json:"league_id"`
		Scorers  []playerStat `json:"scorers"`
		Assists  []playerStat `json:"assists"`
	}{
		LeagueID: leagueID,
		Scorers:  make([]playerStat, 0, len(scorers)),
		Assists:  make([]playerStat, 0, len(assists)),
	}
	for _, s := range scorers {
		resp.Scorers = append(resp.Scorers, playerStat{
			PlayerID: s.PlayerID, PlayerName: s.PlayerName, TeamID: s.TeamID, TeamName: s.TeamName, Value: int(s.Value),
		})
	}
	for _, a := range assists {
		resp.Assists = append(resp.Assists, playerStat{
			PlayerID: a.PlayerID, PlayerName: a.PlayerName, TeamID: a.TeamID, TeamName: a.TeamName, Value: int(a.Value),
		})
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

type teamDetail struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
	LogoURL   string `json:"logo_url"`
	LeagueID  string `json:"league_id"`
	Venue     string `json:"venue"`
	FormLast5 string `json:"form_last5"`
}

type fdrFixture struct {
	MatchID    string    `json:"match_id"`
	KickoffAt  time.Time `json:"kickoff_at"`
	Opponent   teamRef   `json:"opponent"`
	Difficulty int       `json:"difficulty"`
}

type progressionPoint struct {
	Matchday int `json:"matchday"`
	Points   int `json:"points"`
}

func (h *handler) team(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	team, err := h.q.GetTeam(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "team not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load team")
		return
	}

	resp := struct {
		Team         teamDetail         `json:"team"`
		League       *leagueRef         `json:"league,omitempty"`
		FDR          []fdrFixture       `json:"fdr"`
		SeasonPoints *int32             `json:"season_points,omitempty"`
		Progression  []progressionPoint `json:"progression"`
	}{
		Team: teamDetail{
			ID: team.ID, Name: team.Name, ShortName: team.ShortName, LogoURL: team.LogoUrl,
			LeagueID: team.LeagueID, Venue: team.Venue, FormLast5: team.FormLast5,
		},
		FDR:         []fdrFixture{},
		Progression: []progressionPoint{},
	}
	if league, err := h.q.GetLeague(r.Context(), team.LeagueID); err == nil {
		resp.League = &leagueRef{ID: league.ID, Name: league.Name, BroadcastLabel: league.BroadcastLabel}
	}

	season, _ := h.q.LatestSeason(r.Context(), team.LeagueID)
	table, _ := h.q.ListStandings(r.Context(), matchesdb.ListStandingsParams{LeagueID: team.LeagueID, Season: season})
	rankByTeam := make(map[string]int, len(table))
	for _, row := range table {
		rankByTeam[row.TeamID] = int(row.Rank)
		if row.TeamID == team.ID {
			resp.SeasonPoints = &row.Points
			var totals []int
			if json.Unmarshal(row.ProgressionJson, &totals) == nil &&
				len(totals) > 0 && len(totals) == int(row.Played) &&
				totals[len(totals)-1] == int(row.Points) {
				for i, points := range totals {
					resp.Progression = append(resp.Progression, progressionPoint{Matchday: i + 1, Points: points})
				}
			}
		}
	}
	total := len(table)
	if total == 0 {
		total = 20
	}

	fixtures, err := h.q.NextFixturesByTeam(r.Context(), matchesdb.NextFixturesByTeamParams{HomeTeamID: team.ID, Limit: 5})
	if err == nil {
		for _, f := range fixtures {
			resp.FDR = append(resp.FDR, fdrFixture{
				MatchID:   f.MatchID,
				KickoffAt: f.KickoffAt,
				Opponent: teamRef{
					ID: f.OpponentID, Name: f.OpponentName, ShortName: f.OpponentShortName, LogoURL: f.OpponentLogoUrl,
				},
				Difficulty: difficultyFor(rankByTeam[f.OpponentID], total),
			})
		}
	}

	httpx.WriteJSON(w, http.StatusOK, resp)
}

type radarMetric struct {
	Metric string  `json:"metric"`
	Value  float64 `json:"value"`
}

func (h *handler) player(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	player, err := h.q.GetPlayer(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "player not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load player")
		return
	}

	stats := parseStats(player.StatsJson)
	team, teamErr := h.q.GetTeam(r.Context(), player.TeamID)
	season := ""
	if teamErr == nil && h.poller != nil {
		detail := h.poller.PlayerStats(r.Context(), team.LeagueID, player.ID)
		if len(detail.Values) > 0 {
			stats = detail.Values
			season = detail.Label
		}
	}
	radar, rates := playerMetrics(stats)
	resp := struct {
		Player struct {
			ID           string `json:"id"`
			TeamID       string `json:"team_id"`
			Name         string `json:"name"`
			Position     string `json:"position"`
			JerseyNumber int    `json:"jersey_number"`
			Goals        int    `json:"goals"`
			Assists      int    `json:"assists"`
		} `json:"player"`
		Team    *teamRef           `json:"team,omitempty"`
		Season  string             `json:"season,omitempty"`
		Minutes float64            `json:"minutes,omitempty"`
		Radar   []radarMetric      `json:"radar"`
		Per90   map[string]float64 `json:"per90"`
	}{Per90: rates, Radar: radar, Season: season, Minutes: stats["minutes"]}
	resp.Player.ID = player.ID
	resp.Player.TeamID = player.TeamID
	resp.Player.Name = player.Name
	resp.Player.Position = player.Position
	resp.Player.JerseyNumber = int(player.JerseyNumber)
	resp.Player.Goals = int(player.Goals)
	resp.Player.Assists = int(player.Assists)
	if v, ok := stats["totalGoals"]; ok {
		resp.Player.Goals = int(v)
	}
	if v, ok := stats["goalAssists"]; ok {
		resp.Player.Assists = int(v)
	}
	if teamErr == nil {
		resp.Team = &teamRef{ID: team.ID, Name: team.Name, ShortName: team.ShortName, LogoURL: team.LogoUrl}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

// Missing fields are unknown, including when the player came from a lineup only.
func playerMetrics(stats map[string]float64) ([]radarMetric, map[string]float64) {
	minutes := stats["minutes"]
	if minutes <= 0 {
		minutes = stats["minutesPlayed"]
	}
	radar := []radarMetric{}
	rates := map[string]float64{}
	for _, field := range []struct {
		label, key string
		names      []string
	}{
		{"Goals", "goals", []string{"totalGoals", "goals"}},
		{"Assists", "assists", []string{"goalAssists", "assists"}},
		{"Shots", "shots", []string{"totalShots", "shots"}},
		{"On target", "shots_on_target", []string{"shotsOnTarget"}},
		{"Key passes", "key_passes", []string{"keyPasses"}},
		{"Shot assists", "shot_assists", []string{"shotAssists"}},
		{"Tackles", "tackles", []string{"totalTackles", "tackles"}},
		{"Duels won", "duels_won", []string{"duelsWon"}},
		{"Appearances", "", []string{"appearances"}},
	} {
		for _, name := range field.names {
			if value, ok := stats[name]; ok {
				radar = append(radar, radarMetric{Metric: field.label, Value: value})
				if minutes > 0 && field.key != "" {
					rates[field.key] = per90(value, minutes)
				}
				break
			}
		}
	}
	return radar, rates
}

// difficultyFor maps an opponent's league rank to a 1..5 fixture difficulty.
func difficultyFor(rank, total int) int {
	if rank <= 0 || total <= 0 {
		return 3
	}
	step := float64(rank-1) / float64(total) * 5
	d := 5 - int(math.Ceil(step))
	if d < 1 {
		d = 1
	}
	if d > 5 {
		d = 5
	}
	return d
}

func per90(value, minutes float64) float64 {
	if minutes <= 0 {
		return 0
	}
	return math.Round(value*90/minutes*100) / 100
}

func parseStats(raw []byte) map[string]float64 {
	out := make(map[string]float64)
	if len(raw) == 0 {
		return out
	}
	var decoded map[string]any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return out
	}
	for k, v := range decoded {
		switch n := v.(type) {
		case float64:
			out[k] = n
		case int:
			out[k] = float64(n)
		case string:
			if parsed, ok := parseFloat(n); ok {
				out[k] = parsed
			}
		}
	}
	return out
}

func parseFloat(s string) (float64, bool) {
	f, err := strconv.ParseFloat(strings.TrimSuffix(s, "%"), 64)
	if err != nil {
		return 0, false
	}
	return f, true
}
