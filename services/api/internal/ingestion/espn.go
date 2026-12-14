package ingestion

import (
	"context"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	defaultESPNBaseURL = "https://site.api.espn.com"
	espnMaxBody        = 8 << 20
)

// ESPNProvider implements FootballDataProvider against ESPN's public JSON API.
type ESPNProvider struct {
	BaseURL    string
	HTTPClient *http.Client
	leagues    []LeagueInfo
	broadcasts map[string]Broadcast
}

// NewESPNProvider loads the league catalogue from config/broadcasts.json.
func NewESPNProvider(baseURL, broadcastsPath string, client *http.Client) (*ESPNProvider, error) {
	broadcasts, err := LoadBroadcasts(broadcastsPath)
	if err != nil {
		return nil, err
	}
	if baseURL == "" {
		baseURL = defaultESPNBaseURL
	}
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	return &ESPNProvider{
		BaseURL:    strings.TrimRight(baseURL, "/"),
		HTTPClient: client,
		leagues:    defaultLeagues(broadcasts),
		broadcasts: broadcasts,
	}, nil
}

// espnHTTPClient returns nil (default client) unless an egress proxy is
// configured, e.g. for hosts whose IP range ESPN rejects.
func espnHTTPClient(proxyURL string) (*http.Client, error) {
	if proxyURL == "" {
		return nil, nil
	}
	u, err := url.Parse(proxyURL)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return nil, fmt.Errorf("ingestion: invalid ESPN_PROXY_URL %q", proxyURL)
	}
	return &http.Client{
		Timeout:   15 * time.Second,
		Transport: &http.Transport{Proxy: http.ProxyURL(u)},
	}, nil
}

// Leagues returns the tracked competitions in polling order.
func (p *ESPNProvider) Leagues() []LeagueInfo { return p.leagues }

// FetchScoreboard pulls one league's fixtures for a WIB calendar date.
func (p *ESPNProvider) FetchScoreboard(ctx context.Context, leagueID string, date time.Time) (Scoreboard, error) {
	url := fmt.Sprintf("%s/apis/site/v2/sports/soccer/%s/scoreboard?dates=%s",
		p.BaseURL, leagueID, date.Format("20060102"))
	var payload espnScoreboard
	if err := p.getJSON(ctx, url, &payload); err != nil {
		return Scoreboard{}, err
	}

	meta, _ := p.broadcast(leagueID)
	league := LeagueInfo{ID: leagueID, Name: meta.Name, BroadcastLabel: meta.Broadcast}
	if len(payload.Leagues) > 0 {
		if payload.Leagues[0].Name != "" {
			league.Name = payload.Leagues[0].Name
		}
		league.LogoURL = firstLogo(payload.Leagues[0].Logos)
	}
	out := Scoreboard{League: league}
	for _, ev := range payload.Events {
		m, ok := parseScoreboardEvent(leagueID, ev)
		if !ok {
			continue
		}
		out.Matches = append(out.Matches, m)
	}
	return out, nil
}

// FetchMatchSummary pulls box score, lineups, momentum and key events for a match.
func (p *ESPNProvider) FetchMatchSummary(ctx context.Context, leagueID, matchID string) (MatchDetails, error) {
	url := fmt.Sprintf("%s/apis/site/v2/sports/soccer/%s/summary?event=%s", p.BaseURL, leagueID, matchID)
	var payload espnSummary
	if err := p.getJSON(ctx, url, &payload); err != nil {
		return MatchDetails{}, err
	}

	details := MatchDetails{
		Stats:    json.RawMessage("[]"),
		Lineups:  json.RawMessage("{}"),
		Momentum: json.RawMessage("[]"),
	}

	var comp espnCompetition
	if len(payload.Header.Competitions) > 0 {
		comp = payload.Header.Competitions[0]
	}
	for _, c := range comp.Competitors {
		switch c.HomeAway {
		case "home":
			details.HomeTeamID = c.Team.ID
		case "away":
			details.AwayTeamID = c.Team.ID
		}
	}

	if len(payload.Boxscore.Teams) > 0 {
		stats := make([]map[string]any, 0, len(payload.Boxscore.Teams)*8)
		for _, team := range payload.Boxscore.Teams {
			for _, s := range team.Statistics {
				value := s.DisplayValue
				if value == "" {
					value = strconv.FormatFloat(float64(s.Value), 'f', -1, 64)
				}
				label := s.DisplayName
				if label == "" {
					label = s.Name
				}
				stats = append(stats, map[string]any{
					"team_id": team.Team.ID,
					"name":    s.Name,
					"label":   label,
					"value":   value,
				})
			}
		}
		if raw, err := json.Marshal(stats); err == nil {
			details.Stats = raw
		}
	}

	lineups := map[string][]map[string]any{"home": {}, "away": {}}
	for _, roster := range payload.Rosters {
		var side string
		switch roster.Team.ID {
		case details.HomeTeamID:
			side = "home"
		case details.AwayTeamID:
			side = "away"
		default:
			continue
		}
		for _, entry := range roster.Roster {
			a := entry.Athlete
			if entry.Jersey != "" {
				a.Jersey = entry.Jersey
			}
			if entry.Position.Abbreviation != "" {
				a.Position = entry.Position
			}
			if entry.Starter != nil {
				a.Starter = *entry.Starter
			}
			lineups[side] = append(lineups[side], map[string]any{
				"id":       a.ID,
				"name":     a.DisplayName,
				"jersey":   a.Jersey.Int(),
				"position": a.Position.Abbreviation,
				"starter":  a.Starter,
			})
		}
	}
	if raw, err := json.Marshal(lineups); err == nil {
		details.Lineups = raw
	}

	if raw := payload.Momentum; len(raw) > 0 && string(raw) != "null" {
		details.Momentum = raw
	}

	events := append([]espnKeyEvent{}, payload.KeyEvents...)
	events = append(events, payload.ScoringPlays...)
	seen := make(map[string]bool, len(events))
	for idx, ev := range events {
		typ := classifyEvent(ev)
		if typ == "" {
			continue
		}
		minute := ev.Clock.DisplayValue
		if minute == "" {
			minute = ev.Type.Text
		}
		id := ev.ID
		if id == "" {
			id = stableEventID(matchID, minute, typ, ev.Text)
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		side := "home"
		switch ev.Team.ID {
		case details.HomeTeamID:
			side = "home"
		case details.AwayTeamID:
			side = "away"
		}
		event := EventInfo{
			ID:        id,
			MatchID:   matchID,
			Minute:    minute,
			EventType: typ,
			Side:      side,
			Detail:    ev.Text,
		}
		if len(ev.Participants) > 0 && ev.Participants[0].Athlete.DisplayName != "" {
			scorer := ev.Participants[0].Athlete
			event.PlayerID = scorer.ID
			event.PlayerName = scorer.DisplayName
		} else if len(ev.AthletesInvolved) > 0 {
			event.PlayerID = ev.AthletesInvolved[0].ID
			event.PlayerName = ev.AthletesInvolved[0].DisplayName
		}
		if event.PlayerName == "" && ev.ShortText != "" && ev.Type.Text != "" && strings.HasSuffix(ev.ShortText, " "+ev.Type.Text) {
			event.PlayerName = strings.TrimSpace(strings.TrimSuffix(ev.ShortText, ev.Type.Text))
		}
		if event.Minute == "" {
			event.Minute = fmt.Sprintf("%d", idx)
		}
		details.Events = append(details.Events, event)
	}
	return details, nil
}

// FetchStandings pulls the league table for a season year (e.g. "2026").
func (p *ESPNProvider) FetchStandings(ctx context.Context, leagueID, season string) ([]StandingInfo, error) {
	url := fmt.Sprintf("%s/apis/v2/sports/soccer/%s/standings", p.BaseURL, leagueID)
	if season != "" {
		url += "?season=" + season
	}
	var payload espnStandings
	if err := p.getJSON(ctx, url, &payload); err != nil {
		return nil, err
	}
	year := season
	if payload.Season.Year > 0 {
		year = strconv.Itoa(payload.Season.Year)
	}

	var entries []espnStandingEntry
	for _, child := range payload.Children {
		entries = append(entries, child.Standings.Entries...)
	}
	entries = append(entries, payload.Standings.Entries...)

	rows := make([]StandingInfo, 0, len(entries))
	for i, entry := range entries {
		if entry.Team.ID == "" {
			continue
		}
		rank := statInt(entry.Stats, "rank")
		if rank == 0 {
			rank = i + 1
		}
		logo := entry.Team.Logo
		if logo == "" {
			logo = firstLogo(entry.Team.Logos)
		}
		row := StandingInfo{
			LeagueID:      leagueID,
			Season:        year,
			TeamID:        entry.Team.ID,
			TeamName:      entry.Team.DisplayName,
			TeamShortName: entry.Team.ShortDisplayName,
			TeamLogo:      logo,
			Rank:          rank,
			Played:        statInt(entry.Stats, "gamesPlayed", "played"),
			Won:           statInt(entry.Stats, "wins"),
			Drawn:         statInt(entry.Stats, "ties", "draws"),
			Lost:          statInt(entry.Stats, "losses"),
			GF:            statInt(entry.Stats, "pointsFor", "goalsFor"),
			GA:            statInt(entry.Stats, "pointsAgainst", "goalsAgainst"),
			GD:            statInt(entry.Stats, "pointDifferential", "goalDifference"),
			Points:        statInt(entry.Stats, "points"),
			Form:          statForm(entry.Stats),
		}
		rows = append(rows, row)
	}
	return rows, nil
}

// FetchTeamRoster pulls a team's squad with its season stat bag.
func (p *ESPNProvider) FetchTeamRoster(ctx context.Context, leagueID, teamID string) ([]PlayerInfo, error) {
	url := fmt.Sprintf("%s/apis/site/v2/sports/soccer/%s/teams/%s/roster", p.BaseURL, leagueID, teamID)
	var payload espnRosterResponse
	if err := p.getJSON(ctx, url, &payload); err != nil {
		return nil, err
	}
	if payload.Team.ID != "" && teamID != "" && payload.Team.ID != teamID {
		return nil, fmt.Errorf("roster team mismatch for %s", teamID)
	}
	athletes := payload.Athletes
	for _, group := range payload.Groups {
		athletes = append(athletes, group.Items...)
	}
	// Some Indonesian clubs have a current continental roster but no
	// domestic feed. Never copy continental stats into domestic leaders.
	if len(athletes) == 0 && leagueID == "idn.1" && teamID != "" {
		var alternate espnRosterResponse
		endpoint := fmt.Sprintf("%s/apis/site/v2/sports/soccer/afc.cup/teams/%s/roster", p.BaseURL, teamID)
		if err := p.getJSON(ctx, endpoint, &alternate); err == nil && alternate.Team.ID == teamID {
			for _, player := range alternate.Athletes {
				player.Stats = nil
				player.Statistics.Splits.Categories = nil
				athletes = append(athletes, player)
			}
		}
	}
	if payload.Team.ID != "" && teamID == "" {
		teamID = payload.Team.ID
	}

	out := make([]PlayerInfo, 0, len(athletes))
	for _, a := range athletes {
		if a.ID == "" {
			continue
		}
		if a.DisplayName == "" {
			a.DisplayName = a.FullName
		}
		if a.DisplayName == "" {
			continue
		}
		for _, category := range a.Statistics.Splits.Categories {
			a.Stats = append(a.Stats, category.Stats...)
		}
		stats := make(map[string]float64, len(a.Stats))
		for _, s := range a.Stats {
			v := float64(s.Value)
			if v == 0 && s.DisplayValue != "" {
				if parsed, err := strconv.ParseFloat(strings.TrimSuffix(s.DisplayValue, "%"), 64); err == nil {
					v = parsed
				}
			}
			stats[s.Name] = v
			switch s.Name {
			case "totalGoals":
				stats["goals"] = v
			case "goalAssists":
				stats["assists"] = v
			}
		}
		out = append(out, PlayerInfo{
			ID:       a.ID,
			TeamID:   teamID,
			Name:     a.DisplayName,
			Position: a.Position.Abbreviation,
			Jersey:   a.Jersey.Int(),
			Goals:    int(stats["goals"]),
			Assists:  int(stats["assists"]),
			Stats:    stats,
		})
	}
	return out, nil
}

func (p *ESPNProvider) broadcast(leagueID string) (Broadcast, bool) {
	b, ok := p.broadcasts[leagueID]
	return b, ok
}

func (p *ESPNProvider) getJSON(ctx context.Context, url string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := p.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("espn request: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("espn %s: status %d", url, resp.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, espnMaxBody)).Decode(dst); err != nil {
		return fmt.Errorf("decode espn response: %w", err)
	}
	return nil
}

func parseScoreboardEvent(leagueID string, ev espnEvent) (MatchInfo, bool) {
	if ev.ID == "" || len(ev.Competitions) == 0 {
		return MatchInfo{}, false
	}
	comp := ev.Competitions[0]
	var home, away espnCompetitor
	for _, c := range comp.Competitors {
		switch c.HomeAway {
		case "home":
			home = c
		case "away":
			away = c
		}
	}
	if home.Team.ID == "" || away.Team.ID == "" {
		return MatchInfo{}, false
	}

	kickoff := parseESPNTime(ev.Date)
	if kickoff.IsZero() {
		kickoff = parseESPNTime(comp.Date)
	}
	if kickoff.IsZero() {
		kickoff = time.Now().UTC()
	}

	status := normalizeStatus(comp.Status)
	if status == "" {
		status = normalizeStatus(ev.Status)
	}
	if status == "" {
		status = "UPCOMING"
	}
	minute := ""
	if status == "LIVE" || status == "FINISHED" || status == "POSTPONED" {
		minute = comp.Status.Type.ShortDetail
		if minute == "" {
			minute = comp.Status.DisplayClock
		}
	}
	if status == "FINISHED" && minute == "" {
		minute = "FT"
	}

	return MatchInfo{
		ID:         ev.ID,
		LeagueID:   leagueID,
		HomeTeam:   teamInfo(leagueID, home),
		AwayTeam:   teamInfo(leagueID, away),
		KickoffAt:  kickoff,
		Status:     status,
		Minute:     minute,
		HomeScore:  home.Score.Int(),
		AwayScore:  away.Score.Int(),
		Stadium:    comp.Venue.FullName,
		IsBigMatch: leagueID == "uefa.champions",
	}, true
}

func teamInfo(leagueID string, c espnCompetitor) TeamInfo {
	name := c.Team.DisplayName
	if name == "" {
		name = c.Team.Name
	}
	short := c.Team.ShortDisplayName
	if short == "" {
		short = c.Team.Abbreviation
	}
	if short == "" {
		short = name
	}
	logo := c.Team.Logo
	if logo == "" {
		logo = firstLogo(c.Team.Logos)
	}
	return TeamInfo{
		ID:        c.Team.ID,
		LeagueID:  leagueID,
		Name:      name,
		ShortName: short,
		LogoURL:   logo,
		Form:      c.Form,
	}
}

func normalizeStatus(st espnStatus) string {
	name := strings.ToUpper(st.Type.Name + " " + st.Type.Description)
	if strings.Contains(name, "POSTPONED") || strings.Contains(name, "CANCELED") || strings.Contains(name, "CANCELLED") {
		return "POSTPONED"
	}
	switch st.Type.State {
	case "pre":
		return "UPCOMING"
	case "in":
		return "LIVE"
	case "post":
		return "FINISHED"
	}
	return ""
}

func classifyEvent(ev espnKeyEvent) string {
	if ev.ScoringPlay {
		return "goal"
	}
	text := strings.ToLower(ev.Type.Text + " " + ev.Text)
	switch {
	case strings.Contains(text, "var review"), strings.Contains(text, "var decision"):
		return "var"
	case strings.Contains(text, "red card"), strings.Contains(text, "second yellow"):
		return "red"
	case strings.Contains(text, "yellow"):
		return "yellow"
	case strings.Contains(text, "substitution"):
		return "sub"
	case strings.Contains(text, "penalty"):
		return "penalty"
	case strings.Contains(text, "shot"), strings.Contains(text, "attempt"):
		return "shot"
	}
	return ""
}

func stableEventID(matchID, minute, typ, text string) string {
	h := fnv.New64a()
	_, _ = h.Write([]byte(matchID + "|" + minute + "|" + typ + "|" + text))
	return fmt.Sprintf("%x", h.Sum64())
}

func firstLogo(logos []espnLogo) string {
	for _, l := range logos {
		if l.Href != "" {
			return l.Href
		}
	}
	return ""
}

// parseESPNTime accepts ESPN timestamps with or without seconds ("...T15:00Z").
func parseESPNTime(raw string) time.Time {
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04Z07:00", "2006-01-02T15:04:05", "2006-01-02T15:04"} {
		if t, err := time.Parse(layout, raw); err == nil {
			return t
		}
	}
	return time.Time{}
}

func statInt(stats []espnStat, names ...string) int {
	for _, want := range names {
		for _, s := range stats {
			if s.Name != want {
				continue
			}
			if s.Value != 0 || s.DisplayValue == "" {
				return int(s.Value)
			}
			v, _ := strconv.Atoi(strings.TrimSpace(s.DisplayValue))
			return v
		}
	}
	return 0
}

func statForm(stats []espnStat) string {
	for _, s := range stats {
		if s.Name != "form" {
			continue
		}
		form := strings.ReplaceAll(s.DisplayValue, ",", "")
		return strings.ReplaceAll(form, " ", "")
	}
	return ""
}

// flexString decodes ESPN fields that are either JSON strings or bare numbers.
type flexString string

func (f *flexString) UnmarshalJSON(b []byte) error {
	if len(b) == 0 || string(b) == "null" {
		*f = ""
		return nil
	}
	if b[0] == '"' {
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		*f = flexString(s)
		return nil
	}
	*f = flexString(b)
	return nil
}

func (f flexString) Int() int {
	v, _ := strconv.Atoi(strings.TrimSpace(string(f)))
	return v
}

// flexFloat decodes ESPN stat values that are either numbers or strings.
type flexFloat float64

func (f *flexFloat) UnmarshalJSON(b []byte) error {
	raw := strings.Trim(string(b), `"`)
	if raw == "" || raw == "null" {
		*f = 0
		return nil
	}
	v, err := strconv.ParseFloat(raw, 64)
	if err != nil {
		*f = 0
		return nil
	}
	*f = flexFloat(v)
	return nil
}

type espnScoreboard struct {
	Leagues []espnLeague `json:"leagues"`
	Events  []espnEvent  `json:"events"`
}

type espnLeague struct {
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	Logos []espnLogo `json:"logos"`
}

type espnLogo struct {
	Href string `json:"href"`
}

type espnEvent struct {
	UID          string            `json:"uid"`
	ID           string            `json:"id"`
	Date         string            `json:"date"`
	Season       espnSeason        `json:"season"`
	Status       espnStatus        `json:"status"`
	Competitions []espnCompetition `json:"competitions"`
}

type espnSeason struct {
	Year int `json:"year"`
}

type espnCompetition struct {
	ID          string           `json:"id"`
	Date        string           `json:"date"`
	Venue       espnVenue        `json:"venue"`
	Competitors []espnCompetitor `json:"competitors"`
	Status      espnStatus       `json:"status"`
}

type espnVenue struct {
	FullName string `json:"fullName"`
}

type espnCompetitor struct {
	ID       string     `json:"id"`
	HomeAway string     `json:"homeAway"`
	Score    flexString `json:"score"`
	Form     string     `json:"form"`
	Winner   bool       `json:"winner"`
	Team     espnTeam   `json:"team"`
}

type espnTeam struct {
	ID               string     `json:"id"`
	DisplayName      string     `json:"displayName"`
	ShortDisplayName string     `json:"shortDisplayName"`
	Name             string     `json:"name"`
	Abbreviation     string     `json:"abbreviation"`
	Logo             string     `json:"logo"`
	Logos            []espnLogo `json:"logos"`
}

type espnStatus struct {
	Clock        float64        `json:"clock"`
	DisplayClock string         `json:"displayClock"`
	Period       int            `json:"period"`
	Type         espnStatusType `json:"type"`
}

type espnStatusType struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	State       string `json:"state"`
	Description string `json:"description"`
	Detail      string `json:"detail"`
	ShortDetail string `json:"shortDetail"`
	Completed   bool   `json:"completed"`
}

type espnSummary struct {
	Header struct {
		Competitions []espnCompetition `json:"competitions"`
		League       espnLeague        `json:"league"`
	} `json:"header"`
	Boxscore struct {
		Teams []espnBoxTeam `json:"teams"`
	} `json:"boxscore"`
	KeyEvents    []espnKeyEvent  `json:"keyEvents"`
	ScoringPlays []espnKeyEvent  `json:"scoringPlays"`
	Rosters      []espnRoster    `json:"rosters"`
	Momentum     json.RawMessage `json:"momentum"`
}

type espnBoxTeam struct {
	Team       espnTeam   `json:"team"`
	Statistics []espnStat `json:"statistics"`
}

type espnKeyEvent struct {
	ShortText    string        `json:"shortText"`
	ID           string        `json:"id"`
	Text         string        `json:"text"`
	Type         espnEventType `json:"type"`
	Clock        espnClock     `json:"clock"`
	Team         espnTeam      `json:"team"`
	Participants []struct {
		Athlete espnAthlete `json:"athlete"`
	} `json:"participants"`
	AthletesInvolved []espnAthlete `json:"athletesInvolved"`
	ScoringPlay      bool          `json:"scoringPlay"`
}

type espnEventType struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type espnClock struct {
	DisplayValue string  `json:"displayValue"`
	Value        float64 `json:"value"`
}

type espnRoster struct {
	Team   espnTeam          `json:"team"`
	Roster []espnRosterEntry `json:"roster"`
}

type espnRosterEntry struct {
	Starter  *bool        `json:"starter"`
	Jersey   flexString   `json:"jersey"`
	Position espnPosition `json:"position"`
	Athlete  espnAthlete  `json:"athlete"`
}

type espnAthlete struct {
	Statistics struct {
		Splits struct {
			Categories []struct {
				Stats []espnStat `json:"stats"`
			} `json:"categories"`
		} `json:"splits"`
	} `json:"statistics"`
	ID          string       `json:"id"`
	DisplayName string       `json:"displayName"`
	FullName    string       `json:"fullName"`
	Jersey      flexString   `json:"jersey"`
	Position    espnPosition `json:"position"`
	Stats       []espnStat   `json:"stats"`
	Starter     bool         `json:"starter"`
}

type espnPosition struct {
	Abbreviation string `json:"abbreviation"`
}

type espnStat struct {
	Name         string    `json:"name"`
	DisplayName  string    `json:"displayName"`
	Value        flexFloat `json:"value"`
	DisplayValue string    `json:"displayValue"`
}

type espnStandings struct {
	Season struct {
		Year int `json:"year"`
	} `json:"season"`
	Children []struct {
		Standings espnStandingsBody `json:"standings"`
	} `json:"children"`
	Standings espnStandingsBody `json:"standings"`
}

type espnStandingsBody struct {
	Entries []espnStandingEntry `json:"entries"`
}

type espnStandingEntry struct {
	Team  espnTeam   `json:"team"`
	Stats []espnStat `json:"stats"`
}

type espnRosterResponse struct {
	Team     espnTeam      `json:"team"`
	Athletes []espnAthlete `json:"athletes"`
	Groups   []espnGroup   `json:"groups"`
}

type espnGroup struct {
	Items []espnAthlete `json:"items"`
}
