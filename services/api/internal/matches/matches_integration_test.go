//go:build integration

package matches

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pitchpulse/api/internal/platform/db/matchesdb"
	"github.com/pitchpulse/api/internal/platform/dbtest"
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
