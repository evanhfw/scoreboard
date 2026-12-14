package ingestion

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"
)

func TestSeasonProgressionAcrossCalendarYears(t *testing.T) {
	fixture := func(id, date string, year int, state string, home, away int) string {
		return fmt.Sprintf(`{"id":%q,"date":%q,"season":{"year":%d},"competitions":[
 {"status":{"type":{"state":%q}},"competitors":[
 {"homeAway":"home","team":{"id":"h"},"score":"%d"},
 {"homeAway":"away","team":{"id":"a"},"score":"%d"}]}]}`, id, date, year, state, home, away)
	}
	first := fixture("first", "2025-09-10T15:00Z", 2025, "post", 2, 0)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("dates") {
		case "2025":
			_, _ = fmt.Fprintf(w, `{"events":[%s,%s,%s]}`, fixture("second", "2025-12-20T15:00Z", 2025, "post", 1, 1), first, fixture("old", "2025-01-10T15:00Z", 2024, "post", 3, 0))
		case "2026":
			_, _ = fmt.Fprintf(w, `{"events":[%s,%s,%s]}`, first, fixture("third", "2026-01-01T15:00Z", 2025, "post", 0, 1), fixture("live", "2026-01-20T15:00Z", 2025, "in", 0, 0))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	p := ESPNProvider{BaseURL: server.URL, HTTPClient: server.Client()}
	results, err := p.seasonResults(context.Background(), "eng.1", "2025", time.Date(2026, 1, 20, 16, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	series := cumulativePoints(results)
	if !slices.Equal(series["h"], []int{3, 4, 4}) || !slices.Equal(series["a"], []int{0, 1, 4}) {
		t.Fatalf("unexpected progression: %v", series)
	}
	if completeHistory(series["h"], StandingInfo{Played: 4, Points: 4}) || completeHistory(series["a"], StandingInfo{Played: 3, Points: 5}) {
		t.Fatal("accepted incomplete or inconsistent history")
	}
}
