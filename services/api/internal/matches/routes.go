package matches

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/ingestion"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

var wib = time.FixedZone("WIB", 7*60*60)

var validStatuses = map[string]bool{
	"UPCOMING": true, "LIVE": true, "FINISHED": true, "POSTPONED": true,
}

// Deps are the shared infrastructure handles needed by the read-only match API.
type Deps struct {
	Poller *ingestion.Poller
	Pool   *pgxpool.Pool
	Redis  *goredis.Client
}

type handler struct {
	poller *ingestion.Poller
	q      *matchesdb.Queries
	rdb    *goredis.Client
	now    func() time.Time
}

// RegisterRoutes mounts /matches, /matches/{id}, /matches/{id}/ics and /search on r.
func RegisterRoutes(r chi.Router, deps Deps) {
	h := &handler{poller: deps.Poller, q: matchesdb.New(deps.Pool), rdb: deps.Redis, now: time.Now}
	r.Get("/matches", h.list)
	r.Get("/matches/{id}", h.get)
	r.Get("/matches/{id}/ics", h.getICS)
	r.Get("/search", h.search)
}

// DetailCacheKey returns the Redis cache key for a single match detail payload.
func DetailCacheKey(id string) string {
	return "matches:detail:v2:" + id
}

// InvalidateMatchDetail removes the cached detail payload for a committed match update.
func InvalidateMatchDetail(ctx context.Context, rdb *goredis.Client, id string) {
	if rdb == nil || id == "" {
		return
	}
	_ = rdb.Del(ctx, DetailCacheKey(id)).Err()
}

type teamRef struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
	LogoURL   string `json:"logo_url"`
}

type leagueRef struct {
	LogoURL        string `json:"logo_url,omitempty"`
	ID             string `json:"id"`
	Name           string `json:"name"`
	BroadcastLabel string `json:"broadcast_label,omitempty"`
}

type matchOut struct {
	HomeRedCards   int64           `json:"home_red_cards,omitempty"`
	AwayRedCards   int64           `json:"away_red_cards,omitempty"`
	Revision       int64           `json:"revision"`
	ID             string          `json:"id"`
	LeagueID       string          `json:"league_id"`
	HomeTeamID     string          `json:"home_team_id"`
	AwayTeamID     string          `json:"away_team_id"`
	KickoffAt      time.Time       `json:"kickoff_at"`
	Status         string          `json:"status"`
	Minute         string          `json:"minute"`
	HomeScore      int             `json:"home_score"`
	AwayScore      int             `json:"away_score"`
	Stadium        string          `json:"stadium"`
	Referee        string          `json:"referee"`
	IsBigMatch     bool            `json:"is_big_match"`
	HomeTeam       teamRef         `json:"home_team"`
	AwayTeam       teamRef         `json:"away_team"`
	League         leagueRef       `json:"league"`
	BroadcastLabel string          `json:"broadcast_label"`
	Stats          json.RawMessage `json:"stats"`
	Lineups        json.RawMessage `json:"lineups"`
	Momentum       json.RawMessage `json:"momentum"`
}

// Keep WIB for clients that predate device-local fixture lists.
func matchLocation(name string) (*time.Location, error) {
	if name == "" {
		return wib, nil
	}
	if name == "Local" || len(name) > 100 {
		return nil, errors.New("invalid time zone")
	}
	return time.LoadLocation(name)
}

func (h *handler) currentTime() time.Time {
	if h.now != nil {
		return h.now()
	}
	return time.Now()
}

func (h *handler) list(w http.ResponseWriter, r *http.Request) {
	loc, err := matchLocation(r.URL.Query().Get("tz"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_timezone", "tz must be an IANA time zone")
		return
	}
	dateRaw := strings.TrimSpace(r.URL.Query().Get("date"))
	status := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("status")))
	if status != "" && !validStatuses[status] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_status", "unknown match status")
		return
	}
	league := strings.TrimSpace(r.URL.Query().Get("league"))

	// Undated status=LIVE returns all currently live fixtures across kickoff dates,
	// uncached so a stale list response never masks a committed score update.
	if dateRaw == "" && status == "LIVE" {
		rows, err := h.q.ListLiveMatches(r.Context(), league)
		if err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load live matches")
			return
		}
		out := struct {
			Matches []matchOut `json:"matches"`
		}{Matches: make([]matchOut, 0, len(rows))}
		for _, row := range rows {
			out.Matches = append(out.Matches, matchFromListRow(row))
		}
		httpx.WriteJSON(w, http.StatusOK, out)
		return
	}

	now := h.currentTime().In(loc)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	if dateRaw != "" {
		parsed, err := time.ParseInLocation("2006-01-02", dateRaw, loc)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_date", "date must be YYYY-MM-DD")
			return
		}
		day = parsed
	}

	key := "matches:list:v3:" + loc.String() + ":" + day.Format("2006-01-02") + ":" + league + ":" + status
	if raw, ok := h.cacheGet(r.Context(), key); ok {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(raw)
		return
	}

	rows, err := h.q.ListMatches(r.Context(), matchesdb.ListMatchesParams{
		KickoffAt:   day,
		KickoffAt_2: day.AddDate(0, 0, 1),
		Column3:     league,
		Column4:     status,
	})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load matches")
		return
	}
	out := struct {
		Matches []matchOut `json:"matches"`
	}{Matches: make([]matchOut, 0, len(rows))}
	for _, row := range rows {
		out.Matches = append(out.Matches, matchFromListRow(row))
	}
	h.writeCached(r.Context(), w, key, out)
}

func (h *handler) get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	key := DetailCacheKey(id)
	if raw, ok := h.cacheGet(r.Context(), key); ok {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(raw)
		return
	}

	row, err := h.q.GetMatch(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "match not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load match")
		return
	}
	events, err := h.q.ListMatchEvents(r.Context(), id)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load match events")
		return
	}
	if h.poller != nil && (row.Status == "LIVE" || row.Status == "FINISHED") {
		namedGoals := 0
		for _, e := range events {
			if (e.EventType == "goal" || e.EventType == "own_goal") && e.PlayerName != "" {
				namedGoals++
			}
		}
		missing := namedGoals < int(row.HomeScore+row.AwayScore)
		if h.poller.RefreshSummary(r.Context(), row.LeagueID, row.ID, row.Status, missing) {
			if updated, err := h.q.GetMatch(r.Context(), id); err == nil {
				row = updated
			}
			if updated, err := h.q.ListMatchEvents(r.Context(), id); err == nil {
				events = updated
			}
		}
	}
	meetings, err := h.q.PreviousMeetings(r.Context(), matchesdb.PreviousMeetingsParams{HomeTeamID: row.HomeTeamID, AwayTeamID: row.AwayTeamID, KickoffAt: row.KickoffAt})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load previous meetings")
		return
	}
	detail := struct {
		Meetings []matchesdb.PreviousMeetingsRow `json:"meetings"`
		Match    matchOut                        `json:"match"`
		Events   []eventOut                      `json:"events"`
	}{Meetings: meetings, Match: matchFromGetRow(row), Events: make([]eventOut, 0, len(events))}
	for _, ev := range events {
		detail.Events = append(detail.Events, eventOut{
			ID:         ev.ID,
			MatchID:    ev.MatchID,
			Minute:     ev.Minute,
			EventType:  ev.EventType,
			Side:       ev.Side,
			PlayerID:   ev.PlayerID,
			PlayerName: ev.PlayerName,
			Detail:     ev.Detail,
		})
	}
	h.writeCached(r.Context(), w, key, detail)
}

func (h *handler) getICS(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	row, err := h.q.GetMatch(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "match not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "failed to load match")
		return
	}
	m := matchFromGetRow(row)
	body := GenerateICS(ICSMatch{
		ID:        m.ID,
		HomeTeam:  m.HomeTeam.Name,
		AwayTeam:  m.AwayTeam.Name,
		League:    m.League.Name,
		Broadcast: m.BroadcastLabel,
		Stadium:   m.Stadium,
		Kickoff:   m.KickoffAt,
	})
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+icsFileName(m.ID)+`"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(body))
}

func (h *handler) search(w http.ResponseWriter, r *http.Request) {
	loc, err := matchLocation(r.URL.Query().Get("tz"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_timezone", "tz must be an IANA time zone")
		return
	}
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_query", "q is required")
		return
	}
	limit := int32(8)
	if raw := r.URL.Query().Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 20 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_limit", "limit must be between 1 and 20")
			return
		}
		limit = int32(n)
	}

	results := make([]searchResult, 0, limit)
	teams, err := h.q.SearchTeams(r.Context(), matchesdb.SearchTeamsParams{Column1: query, Limit: limit})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "search failed")
		return
	}
	for _, t := range teams {
		results = append(results, searchResult{
			Type: "team", ID: t.ID, Label: t.Name, Sublabel: "Team", Href: "/teams/" + t.ID,
		})
	}
	players, err := h.q.SearchPlayers(r.Context(), matchesdb.SearchPlayersParams{Column1: query, Limit: limit})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "search failed")
		return
	}
	for _, p := range players {
		results = append(results, searchResult{
			Type: "player", ID: p.ID, Label: p.Name, Sublabel: p.TeamName, Href: "/players/" + p.ID,
		})
	}
	fixtures, err := h.q.SearchMatches(r.Context(), matchesdb.SearchMatchesParams{Column1: query, Limit: limit})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "db_error", "search failed")
		return
	}
	for _, f := range fixtures {
		results = append(results, searchResult{
			Type:     "match",
			ID:       f.ID,
			Label:    f.HomeName + " vs " + f.AwayName,
			Sublabel: f.LeagueName + " • " + f.KickoffAt.In(loc).Format("02 Jan 15:04"),
			Href:     "/matches/" + f.ID,
		})
	}
	if len(results) > int(limit) {
		results = results[:limit]
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		Results []searchResult `json:"results"`
	}{Results: results})
}

type eventOut struct {
	ID         string `json:"id"`
	MatchID    string `json:"match_id"`
	Minute     string `json:"minute"`
	EventType  string `json:"event_type"`
	Side       string `json:"side"`
	PlayerID   string `json:"player_id"`
	PlayerName string `json:"player_name"`
	Detail     string `json:"detail"`
}

type searchResult struct {
	Type     string `json:"type"`
	ID       string `json:"id"`
	Label    string `json:"label"`
	Sublabel string `json:"sublabel"`
	Href     string `json:"href"`
}

func matchFromListRow(row matchesdb.ListMatchesRow) matchOut {
	return matchOut{
		ID: row.ID, LeagueID: row.LeagueID, HomeTeamID: row.HomeTeamID, AwayTeamID: row.AwayTeamID,
		KickoffAt: row.KickoffAt, Status: row.Status, Minute: row.Minute,
		HomeScore: int(row.HomeScore), AwayScore: int(row.AwayScore),
		HomeRedCards: row.HomeRedCards, AwayRedCards: row.AwayRedCards,
		Revision: row.Revision,
		Stadium:  row.Stadium, Referee: row.Referee, IsBigMatch: row.IsBigMatch,
		HomeTeam:       teamRef{ID: row.HomeTeamID, Name: row.HomeName, ShortName: row.HomeShortName, LogoURL: row.HomeLogoUrl},
		AwayTeam:       teamRef{ID: row.AwayTeamID, Name: row.AwayName, ShortName: row.AwayShortName, LogoURL: row.AwayLogoUrl},
		League:         leagueRef{ID: row.LeagueID, Name: row.LeagueName, LogoURL: row.LeagueLogoUrl, BroadcastLabel: row.BroadcastLabel},
		BroadcastLabel: row.BroadcastLabel,
		Stats:          rawOr(row.StatsJson, "[]"),
		Lineups:        rawOr(row.LineupsJson, "{}"),
		Momentum:       rawOr(row.MomentumJson, "[]"),
	}
}

func matchFromGetRow(row matchesdb.GetMatchRow) matchOut {
	return matchOut{
		ID: row.ID, LeagueID: row.LeagueID, HomeTeamID: row.HomeTeamID, AwayTeamID: row.AwayTeamID,
		KickoffAt: row.KickoffAt, Status: row.Status, Minute: row.Minute,
		HomeScore: int(row.HomeScore), AwayScore: int(row.AwayScore),
		HomeRedCards: row.HomeRedCards, AwayRedCards: row.AwayRedCards,
		Revision: row.Revision,
		Stadium:  row.Stadium, Referee: row.Referee, IsBigMatch: row.IsBigMatch,
		HomeTeam:       teamRef{ID: row.HomeTeamID, Name: row.HomeName, ShortName: row.HomeShortName, LogoURL: row.HomeLogoUrl},
		AwayTeam:       teamRef{ID: row.AwayTeamID, Name: row.AwayName, ShortName: row.AwayShortName, LogoURL: row.AwayLogoUrl},
		League:         leagueRef{ID: row.LeagueID, Name: row.LeagueName, LogoURL: row.LeagueLogoUrl, BroadcastLabel: row.BroadcastLabel},
		BroadcastLabel: row.BroadcastLabel,
		Stats:          rawOr(row.StatsJson, "[]"),
		Lineups:        rawOr(row.LineupsJson, "{}"),
		Momentum:       rawOr(row.MomentumJson, "[]"),
	}
}

func rawOr(raw []byte, fallback string) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage(fallback)
	}
	return json.RawMessage(raw)
}

const cacheTTL = 10 * time.Second

func (h *handler) cacheGet(ctx context.Context, key string) ([]byte, bool) {
	if h.rdb == nil {
		return nil, false
	}
	raw, err := h.rdb.Get(ctx, key).Bytes()
	if err != nil {
		return nil, false
	}
	return raw, true
}

func (h *handler) writeCached(ctx context.Context, w http.ResponseWriter, key string, v any) {
	raw, err := json.Marshal(v)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "encode_error", "failed to encode response")
		return
	}
	if h.rdb != nil {
		h.rdb.Set(ctx, key, raw, cacheTTL)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(raw)
}
