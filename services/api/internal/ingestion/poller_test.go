package ingestion

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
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
	revisions     map[string]int64
	trackedLive   []matchesdb.TrackedLiveMatchRow
	teamLeagues   map[string]string

	failUpsertMatch   error
	failUpdateDetails error
	failUpsertEvent   error
	txRollbackCount   int
}

func (f *fakeStore) UpsertLeague(context.Context, matchesdb.UpsertLeagueParams) error { return nil }
func (f *fakeStore) UpsertTeam(_ context.Context, arg matchesdb.UpsertTeamParams) error {
	if f.teamLeagues == nil {
		f.teamLeagues = make(map[string]string)
	}
	f.teamLeagues[arg.ID] = arg.LeagueID
	return nil
}
func (f *fakeStore) EnsureTeam(_ context.Context, arg matchesdb.EnsureTeamParams) error {
	if f.teamLeagues == nil {
		f.teamLeagues = make(map[string]string)
	}
	if _, exists := f.teamLeagues[arg.ID]; !exists {
		f.teamLeagues[arg.ID] = arg.LeagueID
	}
	return nil
}
func (f *fakeStore) UpsertMatch(context.Context, matchesdb.UpsertMatchParams) error {
	if f.failUpsertMatch != nil {
		return f.failUpsertMatch
	}
	f.matchUpserts++
	return nil
}
func (f *fakeStore) UpsertMatchReturningRevision(_ context.Context, arg matchesdb.UpsertMatchParams) (int64, error) {
	if f.failUpsertMatch != nil {
		return 0, f.failUpsertMatch
	}
	f.matchUpserts++
	if f.revisions == nil {
		f.revisions = make(map[string]int64)
	}
	f.revisions[arg.ID]++
	return f.revisions[arg.ID], nil
}
func (f *fakeStore) BumpMatchRevision(_ context.Context, id string) (int64, error) {
	if f.revisions == nil {
		f.revisions = make(map[string]int64)
	}
	f.revisions[id]++
	return f.revisions[id], nil
}
func (f *fakeStore) ListTrackedLiveMatches(context.Context) ([]matchesdb.TrackedLiveMatchRow, error) {
	return f.trackedLive, nil
}
func (f *fakeStore) UpdateMatchDetails(context.Context, matchesdb.UpdateMatchDetailsParams) error {
	if f.failUpdateDetails != nil {
		return f.failUpdateDetails
	}
	return nil
}
func (f *fakeStore) UpsertMatchEvent(context.Context, matchesdb.UpsertMatchEventParams) error {
	if f.failUpsertEvent != nil {
		return f.failUpsertEvent
	}
	f.eventUpserts++
	return nil
}
func (f *fakeStore) UpsertStanding(context.Context, matchesdb.UpsertStandingParams) error { return nil }
func (f *fakeStore) UpsertPlayer(context.Context, matchesdb.UpsertPlayerParams) error {
	f.playerUpserts++
	return nil
}

func (f *fakeStore) InTx(_ context.Context, fn func(txStore Store, tx pgx.Tx) error) error {
	// Snapshot mutable counters/revisions so a simulated rollback restores pre-tx state.
	origMatch := f.matchUpserts
	origEvent := f.eventUpserts
	origRev := make(map[string]int64, len(f.revisions))
	for k, v := range f.revisions {
		origRev[k] = v
	}
	if err := fn(f, nil); err != nil {
		f.matchUpserts = origMatch
		f.eventUpserts = origEvent
		f.revisions = origRev
		f.txRollbackCount++
		return err
	}
	return nil
}

type fakeProvider struct {
	league            LeagueInfo
	matches           []MatchInfo
	matchesByDate     map[string][]MatchInfo
	standingsByLeague map[string][]StandingInfo
	details           MatchDetails
	summaryErr        error
	summaryCalls      int
	fetchedDates      []string
}

func (f *fakeProvider) Leagues() []LeagueInfo { return []LeagueInfo{f.league} }
func (f *fakeProvider) FetchScoreboard(_ context.Context, _ string, date time.Time) (Scoreboard, error) {
	key := date.Format("20060102")
	f.fetchedDates = append(f.fetchedDates, key)
	if f.matchesByDate != nil {
		return Scoreboard{League: f.league, Matches: f.matchesByDate[key]}, nil
	}
	return Scoreboard{League: f.league, Matches: f.matches}, nil
}
func (f *fakeProvider) FetchMatchSummary(context.Context, string, string) (MatchDetails, error) {
	f.summaryCalls++
	if f.summaryErr != nil {
		return MatchDetails{}, f.summaryErr
	}
	return f.details, nil
}
func (f *fakeProvider) FetchStandings(_ context.Context, leagueID, _ string) ([]StandingInfo, error) {
	return f.standingsByLeague[leagueID], nil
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
		KickoffAt:  time.Date(2026, 1, 1, 11, 0, 0, 0, time.UTC),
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

	var invalidated []string
	p.SetMatchInvalidator(func(_ context.Context, matchID string) {
		invalidated = append(invalidated, matchID)
	})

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
	if ev.Revision <= 1 {
		t.Fatalf("expected monotonic event revision > 1, got %d", ev.Revision)
	}
	if ev.OccurredAt.IsZero() {
		t.Fatal("occurred_at not set")
	}
	if len(pub.states) != 1 {
		t.Fatalf("states = %d, want 1", len(pub.states))
	}
	if pub.states[0].Status != "LIVE" || pub.states[0].HomeScore != 1 || pub.states[0].Minute != "23'" || pub.states[0].Revision <= 1 {
		t.Fatalf("state = %+v", pub.states[0])
	}
	if len(invalidated) == 0 {
		t.Fatal("expected match detail cache invalidation after commit")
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

func TestPollerRollbackDoesNotPublishAndRecoversNextPoll(t *testing.T) {
	provider := &fakeProvider{league: LeagueInfo{ID: "eng.1", Name: "Premier League"}, matches: []MatchInfo{baseMatch()}}
	store := &fakeStore{}
	pub := &fakePublisher{}
	stats := eventbus.NewOpsStats()
	p := testPoller(provider, store, pub)
	p.SetMetrics(stats)
	p.now = func() time.Time { return time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC) }

	// Baseline commit.
	p.pollOnce(context.Background())

	// Next poll has a goal + FINISHED status, but event write fails -> rollback!
	finished := baseMatch()
	finished.Status = "FINISHED"
	finished.Minute = "FT"
	finished.HomeScore = 1
	provider.matches = []MatchInfo{finished}
	provider.details = MatchDetails{
		Events: []EventInfo{{
			ID:         "goal-late",
			MatchID:    "m1",
			Minute:     "90'",
			EventType:  "goal",
			Side:       "home",
			PlayerName: "Striker",
		}},
	}
	store.failUpsertEvent = errors.New("simulated db error")

	p.pollOnce(context.Background())
	if store.txRollbackCount != 1 {
		t.Fatalf("txRollbackCount = %d, want 1", store.txRollbackCount)
	}
	if len(pub.events) != 0 || len(pub.states) != 0 {
		t.Fatalf("rolled-back write must not publish: events=%d states=%d", len(pub.events), len(pub.states))
	}
	if p.summarized["m1"] == "FINISHED" {
		t.Fatal("final-summary marker must not advance on rollback")
	}

	// Recover on the next poll: score, event, and final-summary marker commit and publish cleanly.
	store.failUpsertEvent = nil
	p.pollOnce(context.Background())
	if len(pub.events) != 1 || len(pub.states) != 1 {
		t.Fatalf("recovery poll should publish once: events=%d states=%d", len(pub.events), len(pub.states))
	}
	if p.summarized["m1"] != "FINISHED" {
		t.Fatalf("final-summary marker = %q, want FINISHED", p.summarized["m1"])
	}
}

func TestPollerIsolatesSummaryTimeoutAndPreservesEvents(t *testing.T) {
	provider := &fakeProvider{league: LeagueInfo{ID: "eng.1", Name: "Premier League"}, matches: []MatchInfo{baseMatch()}}
	provider.details = MatchDetails{
		Events: []EventInfo{{
			ID:         "goal-1",
			MatchID:    "m1",
			Minute:     "10'",
			EventType:  "goal",
			Side:       "home",
			PlayerName: "Early Scorer",
		}},
	}
	store := &fakeStore{}
	pub := &fakePublisher{}
	p := testPoller(provider, store, pub)
	p.now = func() time.Time { return time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC) }

	// Baseline with 1 known event.
	p.pollOnce(context.Background())

	// Summary times out while scoreboard moves to FINISHED 2-0.
	finished := baseMatch()
	finished.Status = "FINISHED"
	finished.Minute = "FT"
	finished.HomeScore = 2
	provider.matches = []MatchInfo{finished}
	provider.summaryErr = context.DeadlineExceeded

	p.pollOnce(context.Background())
	if len(pub.states) != 1 || pub.states[0].HomeScore != 2 || pub.states[0].Status != "FINISHED" {
		t.Fatalf("scoreboard update should still commit and publish on summary timeout, got %+v", pub.states)
	}
	if len(p.prev["m1"].Events) != 1 || p.prev["m1"].Events[0].ID != "goal-1" {
		t.Fatalf("previous events must be preserved on summary timeout, got %+v", p.prev["m1"].Events)
	}
	if p.summarized["m1"] == "FINISHED" {
		t.Fatal("summary must stay retryable when FetchMatchSummary timed out")
	}

	// Next poll: summary succeeds -> retries and publishes only the new goal-2 (not duplicate goal-1).
	provider.summaryErr = nil
	provider.details = MatchDetails{
		Events: []EventInfo{
			{ID: "goal-1", MatchID: "m1", Minute: "10'", EventType: "goal", Side: "home", PlayerName: "Early Scorer"},
			{ID: "goal-2", MatchID: "m1", Minute: "80'", EventType: "goal", Side: "home", PlayerName: "Late Scorer"},
		},
	}
	p.pollOnce(context.Background())
	if len(pub.events) != 1 || pub.events[0].EventID != "goal-2" {
		t.Fatalf("expected only new goal-2 on retry, got %+v", pub.events)
	}
	if p.summarized["m1"] != "FINISHED" {
		t.Fatalf("expected summarized=FINISHED after successful retry, got %q", p.summarized["m1"])
	}
}

func TestPollerMidnightPreviousDayLiveAndStaleReconciliation(t *testing.T) {
	jakarta := time.FixedZone("WIB", 7*3600)
	// 00:01 WIB on 2026-01-02 (17:01 UTC on 2026-01-01).
	now := time.Date(2026, 1, 2, 0, 1, 0, 0, jakarta)
	prevKey := now.AddDate(0, 0, -1).Format("20060102")
	todayKey := now.Format("20060102")

	lateLive := baseMatch()
	lateLive.ID = "late-live"
	lateLive.KickoffAt = time.Date(2026, 1, 1, 23, 0, 0, 0, jakarta)
	lateLive.Status = "LIVE"
	lateLive.Minute = "61'"

	provider := &fakeProvider{
		league: LeagueInfo{ID: "eng.1", Name: "Premier League"},
		matchesByDate: map[string][]MatchInfo{
			prevKey:  {lateLive},
			todayKey: {},
		},
	}
	store := &fakeStore{
		trackedLive: []matchesdb.TrackedLiveMatchRow{{
			ID:        "late-live",
			LeagueID:  "eng.1",
			KickoffAt: lateLive.KickoffAt,
		}},
	}
	pub := &fakePublisher{}
	p := testPoller(provider, store, pub)
	p.now = func() time.Time { return now }

	live, _ := p.pollOnce(context.Background())
	if !live {
		t.Fatal("expected poller to stay on live cadence for previous-day live match after midnight")
	}

	// Next poll: previous-day match finishes -> reconciled to FINISHED and live cadence stops.
	lateFinished := lateLive
	lateFinished.Status = "FINISHED"
	lateFinished.Minute = "FT"
	provider.matchesByDate[prevKey] = []MatchInfo{lateFinished}

	live, _ = p.pollOnce(context.Background())
	if live {
		t.Fatal("expected live=false after previous-day match reconciles to FINISHED")
	}
	if len(pub.states) != 1 || pub.states[0].Status != "FINISHED" {
		t.Fatalf("expected FINISHED state update for reconciled match, got %+v", pub.states)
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

func TestPreviousDayResultWithoutLiveSnapshot(t *testing.T) {
	now := time.Date(2026, 1, 2, 20, 0, 0, 0, wib)
	match := baseMatch()
	match.Status, match.Minute, match.HomeScore = "FINISHED", "FT", 2
	provider := &fakeProvider{
		league:        LeagueInfo{ID: match.LeagueID},
		matchesByDate: map[string][]MatchInfo{"20260101": {match}},
	}
	pub := &fakePublisher{}
	p := testPoller(provider, &fakeStore{}, pub)
	p.now = func() time.Time { return now }
	p.pollOnce(context.Background())
	if got := p.prev[match.ID]; got.Status != "FINISHED" || got.HomeScore != 2 || len(pub.states) != 0 {
		t.Fatalf("expected a silent final score backfill, got %+v", got)
	}
	now = now.Add(5 * time.Minute)
	p.pollOnce(context.Background())
	if len(provider.fetchedDates) != 3 {
		t.Fatalf("unexpected requests between reconciliations: %v", provider.fetchedDates)
	}
	now = now.Add(25 * time.Minute)
	match.HomeScore = 3
	provider.matchesByDate["20260101"] = []MatchInfo{match}
	p.pollOnce(context.Background())
	if p.prev[match.ID].HomeScore != 3 {
		t.Fatal("missed corrected result on next reconciliation")
	}
}

func TestIsDomesticLeague(t *testing.T) {
	domestic := []string{
		"esp.1", "eng.1", "ita.1", "idn.1", "ger.1", "fra.1", "esp.2", "eng.5",
		"eng.w.1", "usa.1", "usa.nwsl", "usa.usl.l1", "can.w.nsl",
	}
	for _, id := range domestic {
		if !isDomesticLeague(id) {
			t.Errorf("isDomesticLeague(%q) = false, want true", id)
		}
	}
	nonDomestic := []string{
		"", "uefa.champions", "uefa.europa", "afc.champions", "caf.champions",
		"conmebol.libertadores", "fifa.cwc", "fifa.world.u20", "esp.copa_del_rey",
		"eng.fa", "fra.1.promotion.relegation", "par.1.supercopa", "usa.nwsl.cup",
		"club.friendly", "global.finalissima",
	}
	for _, id := range nonDomestic {
		if isDomesticLeague(id) {
			t.Errorf("isDomesticLeague(%q) = true, want false", id)
		}
	}
}

func TestCupMatchDoesNotOverwriteDomesticTeamLeague(t *testing.T) {
	store := &fakeStore{teamLeagues: map[string]string{"83": "esp.1"}}
	p := testPoller(&fakeProvider{}, store, nil)

	uclMatch := MatchInfo{
		ID:       "ucl-1",
		LeagueID: "uefa.champions",
		HomeTeam: TeamInfo{ID: "83", Name: "Barcelona", ShortName: "BAR"},
		AwayTeam: TeamInfo{ID: "570", Name: "Club Brugge", ShortName: "CLU"},
	}
	if err := p.upsertTeamsWithStore(context.Background(), store, uclMatch); err != nil {
		t.Fatalf("upsertTeamsWithStore: %v", err)
	}
	if got := store.teamLeagues["83"]; got != "esp.1" {
		t.Fatalf("Barcelona league_id = %q, want esp.1", got)
	}
	if got := store.teamLeagues["570"]; got != "uefa.champions" {
		t.Fatalf("new UCL team league_id = %q, want uefa.champions", got)
	}
}

func TestSyncLeagueRepairsCorruptedDomesticLeagueAndIgnoresCup(t *testing.T) {
	store := &fakeStore{teamLeagues: map[string]string{"83": "uefa.champions"}}
	provider := &fakeProvider{
		standingsByLeague: map[string][]StandingInfo{
			"esp.1": {
				{LeagueID: "esp.1", Season: "2026", TeamID: "83", TeamName: "Barcelona", Rank: 1, Played: 17, Points: 48},
			},
			"uefa.champions": {
				{LeagueID: "uefa.champions", Season: "2026", TeamID: "83", TeamName: "Barcelona", Rank: 2, Played: 6, Points: 15},
			},
		},
	}
	p := testPoller(provider, store, nil)

	if err := p.syncLeague(context.Background(), LeagueInfo{ID: "esp.1"}, time.Now()); err != nil {
		t.Fatalf("syncLeague(esp.1): %v", err)
	}
	if got := store.teamLeagues["83"]; got != "esp.1" {
		t.Fatalf("after esp.1 standings sync, Barcelona league_id = %q, want esp.1", got)
	}

	if err := p.syncLeague(context.Background(), LeagueInfo{ID: "uefa.champions"}, time.Now()); err != nil {
		t.Fatalf("syncLeague(uefa.champions): %v", err)
	}
	if got := store.teamLeagues["83"]; got != "esp.1" {
		t.Fatalf("after uefa.champions standings sync, Barcelona league_id = %q, want esp.1", got)
	}
}
