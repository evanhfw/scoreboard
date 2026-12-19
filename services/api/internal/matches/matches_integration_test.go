//go:build integration

package matches

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/dbtest"
)

func TestIntegrationListMatchesWIBDayWindow(t *testing.T) {
	pool := dbtest.Pool(t)
	inWindow := dbtest.NewMatch(t, pool, time.Date(2026, 6, 15, 0, 30, 0, 0, wib))
	previousDay := dbtest.NewMatch(t, pool, time.Date(2026, 6, 14, 23, 30, 0, 0, wib))
	nextDay := dbtest.NewMatch(t, pool, time.Date(2026, 6, 16, 0, 30, 0, 0, wib))

	h := &handler{q: matchesdb.New(pool)}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/matches?date=2026-06-15", nil)
	h.list(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var body struct {
		Matches []matchOut `json:"matches"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}

	seen := make(map[string]bool, len(body.Matches))
	for _, m := range body.Matches {
		seen[m.ID] = true
	}
	if !seen[inWindow.MatchID] {
		t.Fatalf("match at 00:30 WIB on 2026-06-15 must be listed, got %d matches", len(body.Matches))
	}
	if seen[previousDay.MatchID] {
		t.Fatalf("match at 23:30 WIB on 2026-06-14 must not be listed")
	}
	if seen[nextDay.MatchID] {
		t.Fatalf("match at 00:30 WIB on 2026-06-16 must not be listed")
	}
}

func TestIntegrationGetMatchJoinsTeams(t *testing.T) {
	pool := dbtest.Pool(t)
	fixture := dbtest.NewMatch(t, pool, time.Date(2026, 6, 15, 19, 30, 0, 0, wib))

	m, err := matchesdb.New(pool).GetMatch(context.Background(), fixture.MatchID)
	if err != nil {
		t.Fatalf("get match: %v", err)
	}
	if m.HomeTeamID != fixture.HomeTeamID || m.AwayTeamID != fixture.AwayTeamID {
		t.Fatalf("unexpected team ids: %s vs %s", m.HomeTeamID, m.AwayTeamID)
	}
	if m.HomeName != "Home FC" || m.AwayName != "Away FC" {
		t.Fatalf("team join missing: home = %q, away = %q", m.HomeName, m.AwayName)
	}
	if m.LeagueName != "Integration League" || m.BroadcastLabel != "Test TV" {
		t.Fatalf("league join missing: name = %q, broadcast = %q", m.LeagueName, m.BroadcastLabel)
	}
}

func TestFixtureDisciplineAndPreviousMeetings(t *testing.T) {
	pool := dbtest.Pool(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 13, 19, 45, 0, 0, time.UTC)
	f := dbtest.NewMatch(t, pool, now)
	_, err := pool.Exec(ctx, `INSERT INTO matches(id,league_id,home_team_id,away_team_id,kickoff_at,status,home_score,away_score)
 VALUES ($1,$2,$3,$4,$5,'FINISHED',2,1)`, f.MatchID+"-older", f.LeagueID, f.AwayTeamID, f.HomeTeamID, now.AddDate(0, -2, 0))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(ctx, "DELETE FROM matches WHERE id=$1", f.MatchID+"-older"); err != nil {
			t.Error(err)
		}
	})
	_, err = pool.Exec(ctx, `INSERT INTO match_events(id,match_id,minute,event_type,side,player_name) VALUES ($1,$2,'65','red','away','Demo')`, f.MatchID+"-red", f.MatchID)
	if err != nil {
		t.Fatal(err)
	}
	h := &handler{q: matchesdb.New(pool)}
	resp := httptest.NewRecorder()
	h.list(resp, httptest.NewRequest("GET", "/matches?date=2026-12-14&tz=Asia%2FJakarta&league="+f.LeagueID, nil))
	var result struct {
		Matches []matchOut `json:"matches"`
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &result); err != nil || len(result.Matches) != 1 || result.Matches[0].AwayRedCards != 1 {
		t.Fatalf("day or red card mismatch: %s", resp.Body.String())
	}
	rows, err := h.q.PreviousMeetings(ctx, matchesdb.PreviousMeetingsParams{HomeTeamID: f.HomeTeamID, AwayTeamID: f.AwayTeamID, KickoffAt: now})
	if err != nil || len(rows) != 1 || rows[0].ID != f.MatchID+"-older" {
		t.Fatalf("previous meetings: %+v, %v", rows, err)
	}
}
