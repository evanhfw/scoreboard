package ingestion

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/pitchpulse/api/internal/platform/config"
	"github.com/pitchpulse/api/internal/platform/db/matchesdb"
	"github.com/pitchpulse/api/internal/platform/eventbus"
)

type fakePublisher struct {
	events []eventbus.MatchEventOccurred
	states []eventbus.MatchStateUpdated
}

func (f *fakePublisher) PublishEvent(ev eventbus.MatchEventOccurred) { f.events = append(f.events, ev) }
func (f *fakePublisher) PublishState(st eventbus.MatchStateUpdated)  { f.states = append(f.states, st) }

type fakeStore struct {
	matchUpserts  int
	eventUpserts  int
	playerUpserts int
}

func (f *fakeStore) UpsertLeague(context.Context, matchesdb.UpsertLeagueParams) error { return nil }
func (f *fakeStore) UpsertTeam(context.Context, matchesdb.UpsertTeamParams) error     { return nil }
func (f *fakeStore) EnsureTeam(context.Context, matchesdb.EnsureTeamParams) error     { return nil }
func (f *fakeStore) UpsertMatch(context.Context, matchesdb.UpsertMatchParams) error {
	f.matchUpserts++
	return nil
}
func (f *fakeStore) UpdateMatchDetails(context.Context, matchesdb.UpdateMatchDetailsParams) error {
	return nil
}
func (f *fakeStore) UpsertMatchEvent(context.Context, matchesdb.UpsertMatchEventParams) error {
	f.eventUpserts++
	return nil
}
func (f *fakeStore) UpsertStanding(context.Context, matchesdb.UpsertStandingParams) error { return nil }
func (f *fakeStore) UpsertPlayer(context.Context, matchesdb.UpsertPlayerParams) error {
	f.playerUpserts++
	return nil
}

type fakeProvider struct {
	league  LeagueInfo
	matches []MatchInfo
	details MatchDetails
}

func (f *fakeProvider) Leagues() []LeagueInfo { return []LeagueInfo{f.league} }
func (f *fakeProvider) FetchScoreboard(context.Context, string, time.Time) (Scoreboard, error) {
	return Scoreboard{League: f.league, Matches: f.matches}, nil
}
func (f *fakeProvider) FetchMatchSummary(context.Context, string, string) (MatchDetails, error) {
	return f.details, nil
}
func (f *fakeProvider) FetchStandings(context.Context, string, string) ([]StandingInfo, error) {
	return nil, nil
}
func (f *fakeProvider) FetchTeamRoster(context.Context, string, string) ([]PlayerInfo, error) {
	return nil, nil
}

func testPoller(provider *fakeProvider, store *fakeStore, pub *fakePublisher) *Poller {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	return newPoller(provider, store, pub, 20*time.Second, 5*time.Minute, 30*time.Minute, log)
}

func baseMatch() MatchInfo {
	return MatchInfo{
		ID:         "m1",
		LeagueID:   "eng.1",
		HomeTeam:   TeamInfo{ID: "h", Name: "Home FC", ShortName: "HOM"},
		AwayTeam:   TeamInfo{ID: "a", Name: "Away FC", ShortName: "AWY"},
		KickoffAt:  time.Now().Add(-time.Hour),
		Status:     "LIVE",
		Minute:     "10'",
		HomeScore:  0,
		AwayScore:  0,
		IsBigMatch: false,
	}
}

func TestPollerPublishesNewEventsAndStateChanges(t *testing.T) {
	provider := &fakeProvider{league: LeagueInfo{ID: "eng.1", Name: "Premier League"}, matches: []MatchInfo{baseMatch()}}
	store := &fakeStore{}
	pub := &fakePublisher{}
	p := testPoller(provider, store, pub)
	p.now = func() time.Time { return time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC) }

	p.pollOnce(context.Background())
	if len(pub.events) != 0 || len(pub.states) != 0 {
		t.Fatalf("baseline poll published events=%d states=%d", len(pub.events), len(pub.states))
	}

	match := baseMatch()
	match.HomeScore = 1
	match.Minute = "23'"
	provider.matches = []MatchInfo{match}
	provider.details = MatchDetails{
		HomeTeamID: "h",
		AwayTeamID: "a",
		Events: []EventInfo{{
			ID:         "goal-1",
			MatchID:    "m1",
			Minute:     "23'",
			EventType:  "goal",
			Side:       "home",
			PlayerName: "Striker",
			Detail:     "Goal!",
		}},
	}

	p.pollOnce(context.Background())
	if len(pub.events) != 1 {
		t.Fatalf("events = %d, want 1", len(pub.events))
	}
	ev := pub.events[0]
	if ev.EventID != "goal-1" || ev.EventType != "goal" || ev.Side != "home" || ev.HomeScore != 1 || ev.HomeTeam != "Home FC" {
		t.Fatalf("event = %+v", ev)
	}
	if ev.OccurredAt.IsZero() {
		t.Fatal("occurred_at not set")
	}
	if len(pub.states) != 1 {
		t.Fatalf("states = %d, want 1", len(pub.states))
	}
	if pub.states[0].Status != "LIVE" || pub.states[0].HomeScore != 1 || pub.states[0].Minute != "23'" {
		t.Fatalf("state = %+v", pub.states[0])
	}

	// Re-polling identical data must not duplicate bus traffic.
	p.pollOnce(context.Background())
	if len(pub.events) != 1 || len(pub.states) != 1 {
		t.Fatalf("duplicate publish events=%d states=%d", len(pub.events), len(pub.states))
	}
	if store.matchUpserts != 3 || store.eventUpserts != 2 {
		t.Fatalf("upserts match=%d event=%d", store.matchUpserts, store.eventUpserts)
	}
}

func TestPollerIntervalSelection(t *testing.T) {
	p := testPoller(&fakeProvider{}, &fakeStore{}, &fakePublisher{})
	cases := []struct {
		live, upcoming bool
		want           time.Duration
	}{
		{true, true, 20 * time.Second},
		{false, true, 5 * time.Minute},
		{false, false, 30 * time.Minute},
	}
	for _, tc := range cases {
		if got := p.intervalFor(tc.live, tc.upcoming); got != tc.want {
			t.Fatalf("interval(%v,%v) = %v, want %v", tc.live, tc.upcoming, got, tc.want)
		}
	}
}

func TestDurationsDefaults(t *testing.T) {
	live, upcoming, idle := durations(config.Config{})
	if live != 20*time.Second || upcoming != 300*time.Second || idle != 1800*time.Second {
		t.Fatalf("durations = %v/%v/%v", live, upcoming, idle)
	}
}

func TestDiffSkipsBaseline(t *testing.T) {
	now := time.Now()
	ev, st := diffSnapshots(map[string]matchSnapshot{}, map[string]matchSnapshot{
		"m1": snapshotFromMatch(baseMatch()),
	}, now)
	if len(ev) != 0 || len(st) != 0 {
		t.Fatalf("baseline diff events=%d states=%d", len(ev), len(st))
	}
}
