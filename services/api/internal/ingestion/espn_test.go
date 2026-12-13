package ingestion

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fixtureHandler(t *testing.T) http.Handler {
	t.Helper()
	serve := func(name string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			raw, err := os.ReadFile(filepath.Join("testdata", name))
			if err != nil {
				t.Fatalf("read fixture %s: %v", name, err)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(raw)
		}
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/apis/site/v2/sports/soccer/eng.1/scoreboard", serve("scoreboard.json"))
	mux.HandleFunc("/apis/site/v2/sports/soccer/eng.1/summary", serve("summary.json"))
	mux.HandleFunc("/apis/v2/sports/soccer/eng.1/standings", serve("standings.json"))
	mux.HandleFunc("/apis/site/v2/sports/soccer/eng.1/teams/360/roster", serve("roster.json"))
	return mux
}

func newTestProvider(t *testing.T) *ESPNProvider {
	t.Helper()
	srv := httptest.NewServer(fixtureHandler(t))
	t.Cleanup(srv.Close)
	p, err := NewESPNProvider(srv.URL, filepath.Join("testdata", "broadcasts.json"), srv.Client())
	if err != nil {
		t.Fatalf("new provider: %v", err)
	}
	return p
}

func TestESPNProviderFetchScoreboard(t *testing.T) {
	p := newTestProvider(t)
	sb, err := p.FetchScoreboard(context.Background(), "eng.1", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("fetch scoreboard: %v", err)
	}
	if sb.League.Name != "English Premier League" {
		t.Fatalf("league name = %q", sb.League.Name)
	}
	if sb.League.BroadcastLabel != "Vidio • Champions TV" {
		t.Fatalf("broadcast label = %q", sb.League.BroadcastLabel)
	}
	if len(sb.Matches) != 1 {
		t.Fatalf("matches = %d", len(sb.Matches))
	}
	m := sb.Matches[0]
	if m.ID != "700001" || m.Status != "LIVE" || m.Minute != "67'" {
		t.Fatalf("match = %+v", m)
	}
	if m.HomeScore != 2 || m.AwayScore != 1 {
		t.Fatalf("score = %d-%d", m.HomeScore, m.AwayScore)
	}
	if m.HomeTeam.Name != "Manchester United" || m.HomeTeam.ShortName != "Man United" {
		t.Fatalf("home team = %+v", m.HomeTeam)
	}
	if m.HomeTeam.Form != "WWDLW" || m.Stadium != "Old Trafford" {
		t.Fatalf("team form/stadium = %q/%q", m.HomeTeam.Form, m.Stadium)
	}
	if !m.KickoffAt.Equal(time.Date(2026, 1, 1, 15, 0, 0, 0, time.UTC)) {
		t.Fatalf("kickoff = %v", m.KickoffAt)
	}
}

func TestESPNProviderFetchMatchSummary(t *testing.T) {
	p := newTestProvider(t)
	details, err := p.FetchMatchSummary(context.Background(), "eng.1", "700001")
	if err != nil {
		t.Fatalf("fetch summary: %v", err)
	}
	if details.HomeTeamID != "360" || details.AwayTeamID != "359" {
		t.Fatalf("team ids = %q/%q", details.HomeTeamID, details.AwayTeamID)
	}
	if len(details.Events) != 2 {
		t.Fatalf("events = %d", len(details.Events))
	}
	goal := details.Events[0]
	if goal.EventType != "goal" || goal.Side != "home" || goal.PlayerName != "Bruno Fernandes" || goal.Minute != "23'" {
		t.Fatalf("goal = %+v", goal)
	}
	if details.Events[1].EventType != "yellow" || details.Events[1].Side != "away" {
		t.Fatalf("card = %+v", details.Events[1])
	}
	if !strings.Contains(string(details.Stats), "possessionPct") {
		t.Fatalf("stats = %s", details.Stats)
	}
	if !strings.Contains(string(details.Lineups), "Bruno Fernandes") {
		t.Fatalf("lineups = %s", details.Lineups)
	}
}

func TestESPNProviderFetchStandings(t *testing.T) {
	p := newTestProvider(t)
	rows, err := p.FetchStandings(context.Background(), "eng.1", "")
	if err != nil {
		t.Fatalf("fetch standings: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows = %d", len(rows))
	}
	first := rows[0]
	if first.Season != "2025" || first.Rank != 1 || first.Points != 46 || first.Form != "WWDLW" {
		t.Fatalf("first row = %+v", first)
	}
	if first.Played != 20 || first.GF != 42 || first.GA != 18 || first.GD != 24 {
		t.Fatalf("stats = %+v", first)
	}
}

func TestESPNProviderFetchTeamRoster(t *testing.T) {
	p := newTestProvider(t)
	players, err := p.FetchTeamRoster(context.Background(), "eng.1", "360")
	if err != nil {
		t.Fatalf("fetch roster: %v", err)
	}
	if len(players) != 2 {
		t.Fatalf("players = %d", len(players))
	}
	bruno := players[0]
	if bruno.Name != "Bruno Fernandes" || bruno.Jersey != 8 || bruno.Goals != 9 || bruno.Assists != 7 {
		t.Fatalf("player = %+v", bruno)
	}
	if bruno.Stats["minutes"] != 1710 || bruno.Position != "AM" {
		t.Fatalf("stats = %+v", bruno)
	}
}

func TestParseESPNTimeAllowsMissingSeconds(t *testing.T) {
	got := parseESPNTime("2026-12-12T15:00Z")
	want := time.Date(2026, 12, 12, 15, 0, 0, 0, time.UTC)
	if !got.Equal(want) {
		t.Fatalf("parseESPNTime = %s, want %s", got, want)
	}
	if !parseESPNTime("2026-12-12T15:04:05Z").Equal(time.Date(2026, 12, 12, 15, 4, 5, 0, time.UTC)) {
		t.Fatal("RFC3339 with seconds must still parse")
	}
	if !parseESPNTime("nonsense").IsZero() {
		t.Fatal("invalid input must return zero time")
	}
}

func TestESPNHTTPClientProxy(t *testing.T) {
	client, err := espnHTTPClient("")
	if err != nil || client != nil {
		t.Fatalf("empty proxy = (%v, %v), want (nil, nil)", client, err)
	}
	client, err = espnHTTPClient("http://127.0.0.1:3128")
	if err != nil || client == nil || client.Transport == nil {
		t.Fatalf("valid proxy = (%v, %v)", client, err)
	}
	for _, bad := range []string{"http://", "127.0.0.1:3128", "::"} {
		if _, err := espnHTTPClient(bad); err == nil {
			t.Fatalf("proxy %q must be rejected", bad)
		}
	}
}

func TestClassifyReviewsAndDiscipline(t *testing.T) {
	for text, want := range map[string]string{"Second yellow card": "red", "VAR decision: no goal": "var", "Penalty missed": "penalty"} {
		if got := classifyEvent(espnKeyEvent{Text: text}); got != want {
			t.Errorf("%s classified as %s", text, got)
		}
	}
}
