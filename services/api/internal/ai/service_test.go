package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
)

type fakeStore struct {
	mu   sync.Mutex
	data map[string]CachedSummary
	gets int
	puts int
}

func newFakeStore() *fakeStore { return &fakeStore{data: map[string]CachedSummary{}} }

func (s *fakeStore) Get(_ context.Context, key string) (*CachedSummary, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.gets++
	cached, ok := s.data[key]
	if !ok {
		return nil, false, nil
	}
	return &cached, true, nil
}

func (s *fakeStore) Put(_ context.Context, key string, cached CachedSummary) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.puts++
	s.data[key] = cached
	return nil
}

func (s *fakeStore) keys() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]string, 0, len(s.data))
	for k := range s.data {
		out = append(out, k)
	}
	return out
}

type fakeRepo struct {
	match     *MatchFacts
	team      *TeamFacts
	favorites []FavoriteTeam
	today     []MatchBrief
	matchCall atomic.Int32
	teamCall  atomic.Int32
}

func (r *fakeRepo) MatchFacts(_ context.Context, id string) (*MatchFacts, error) {
	r.matchCall.Add(1)
	if r.match == nil || r.match.Match.ID != id {
		return nil, ErrNotFound
	}
	return r.match, nil
}

func (r *fakeRepo) TeamFacts(_ context.Context, id string) (*TeamFacts, error) {
	r.teamCall.Add(1)
	if r.team == nil || r.team.Team.ID != id {
		return nil, ErrNotFound
	}
	return r.team, nil
}

func (r *fakeRepo) FavoriteTeams(context.Context, uuid.UUID) ([]FavoriteTeam, error) {
	return r.favorites, nil
}

func (r *fakeRepo) TodayMatches(context.Context, time.Time, time.Time) ([]MatchBrief, error) {
	return r.today, nil
}

func sampleFacts() *MatchFacts {
	return &MatchFacts{
		Match: MatchInfo{
			ID:           "m1",
			LeagueID:     "idn.1",
			LeagueName:   "Liga 1",
			HomeTeamID:   "persija",
			HomeTeamName: "Persija",
			HomeForm:     "WWDLW",
			AwayTeamID:   "persib",
			AwayTeamName: "Persib",
			AwayForm:     "DWLWW",
			KickoffAt:    time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC),
			Status:       "LIVE",
			Minute:       "67'",
			HomeScore:    1,
			AwayScore:    1,
			Stadium:      "GBK",
		},
		Events: []EventInfo{{Minute: "12'", Type: "goal", Side: "home", PlayerName: "Riko"}},
		Standings: []StandingInfo{
			{TeamID: "persija", TeamName: "Persija", Rank: 2, Played: 10, Won: 6, Drawn: 3, Lost: 1, GF: 18, GA: 8, Points: 21},
			{TeamID: "persib", TeamName: "Persib", Rank: 4, Played: 10, Won: 5, Drawn: 3, Lost: 2, GF: 15, GA: 10, Points: 18},
		},
		TopPlayers: map[string][]PlayerInfo{
			"persija": {{Name: "Riko", Position: "FW", Goals: 8, Assists: 2}},
			"persib":  {{Name: "Dedi", Position: "MF", Goals: 4, Assists: 6}},
		},
	}
}

func sampleTeam(id, name string) *TeamFacts {
	return &TeamFacts{
		Team:   TeamInfo{ID: id, LeagueID: "idn.1", Name: name, ShortName: name, FormLast5: "WWDLW"},
		Recent: []MatchBrief{{ID: "m0", HomeTeamName: name, AwayTeamName: "Lain", HomeScore: 2, AwayScore: 1, Status: "FINISHED"}},
	}
}

// fakeLLM returns a client pointed at a mock OpenAI-compatible server. The
// handler receives the request body and returns a non-streaming completion.
func fakeLLM(t *testing.T, respond func(body string) string, calls *atomic.Int32) *Client {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls != nil {
			calls.Add(1)
		}
		raw, _ := io.ReadAll(r.Body)
		content := respond(string(raw))
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":      "chatcmpl-test",
			"object":  "chat.completion",
			"created": 0,
			"model":   "test-model",
			"choices": []map[string]any{{
				"index":         0,
				"message":       map[string]string{"role": "assistant", "content": content},
				"finish_reason": "stop",
			}},
		})
	}))
	t.Cleanup(srv.Close)
	return NewClient(config.Config{LLMBaseURL: srv.URL, LLMModel: "test-model", LLMTimeout: 5 * time.Second})
}

func newTestService(t *testing.T, store SummaryStore, repo ContextStore, llm *Client) *Service {
	t.Helper()
	return &Service{
		llm:   llm,
		cache: store,
		repo:  repo,
		log:   slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
}

func TestMatchPreviewCacheHitAndMiss(t *testing.T) {
	var calls atomic.Int32
	llm := fakeLLM(t, func(string) string { return `{"content":"preview persija vs persib"}` }, &calls)
	store := newFakeStore()
	repo := &fakeRepo{match: sampleFacts()}
	svc := newTestService(t, store, repo, llm)

	first, err := svc.MatchPreview(context.Background(), "m1")
	if err != nil {
		t.Fatalf("first call: %v", err)
	}
	if first.Content != "preview persija vs persib" {
		t.Fatalf("unexpected content %q", first.Content)
	}
	if first.Type != "preview" || first.EntityID != "m1" || first.Model != "test-model" {
		t.Fatalf("unexpected summary metadata: %+v", first)
	}

	second, err := svc.MatchPreview(context.Background(), "m1")
	if err != nil {
		t.Fatalf("second call: %v", err)
	}
	if second.Content != first.Content {
		t.Fatalf("cache returned different content")
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("llm calls = %d, want 1", got)
	}
	if keys := store.keys(); len(keys) != 1 || keys[0] != "preview:m1" {
		t.Fatalf("cache keys = %v", keys)
	}
}

func TestMatchCatchupKeyUsesScoreAndMinuteBucket(t *testing.T) {
	var calls atomic.Int32
	llm := fakeLLM(t, func(string) string { return `{"content":"catchup"}` }, &calls)
	store := newFakeStore()
	repo := &fakeRepo{match: sampleFacts()}
	svc := newTestService(t, store, repo, llm)

	if _, err := svc.MatchCatchup(context.Background(), "m1"); err != nil {
		t.Fatalf("catchup: %v", err)
	}
	if keys := store.keys(); len(keys) != 1 || keys[0] != "catchup:m1:1-1:60" {
		t.Fatalf("cache keys = %v", keys)
	}

	// Changing the minute bucket or score must produce a new key and call.
	repo.match.Match.Minute = "82'"
	repo.match.Match.AwayScore = 2
	if _, err := svc.MatchCatchup(context.Background(), "m1"); err != nil {
		t.Fatalf("catchup 2: %v", err)
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("llm calls = %d, want 2", got)
	}
}

func TestMatchRecapRequiresFinished(t *testing.T) {
	llm := fakeLLM(t, func(string) string { return `{"content":"recap"}` }, &atomic.Int32{})
	repo := &fakeRepo{match: sampleFacts()}
	svc := newTestService(t, newFakeStore(), repo, llm)

	if _, err := svc.MatchRecap(context.Background(), "m1"); err != ErrNotFinished {
		t.Fatalf("err = %v, want ErrNotFinished", err)
	}

	repo.match.Match.Status = "FINISHED"
	repo.match.Match.Minute = "FT"
	sum, err := svc.MatchRecap(context.Background(), "m1")
	if err != nil {
		t.Fatalf("recap: %v", err)
	}
	if sum.Content != "recap" {
		t.Fatalf("content = %q", sum.Content)
	}
}

func TestSingleflightCollapsesConcurrentGeneration(t *testing.T) {
	var calls atomic.Int32
	llm := fakeLLM(t, func(string) string {
		time.Sleep(40 * time.Millisecond)
		return `{"content":"shared"}`
	}, &calls)
	store := newFakeStore()
	repo := &fakeRepo{match: sampleFacts()}
	svc := newTestService(t, store, repo, llm)

	const n = 8
	var wg sync.WaitGroup
	errs := make(chan error, n)
	for range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := svc.MatchPreview(context.Background(), "m1")
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatalf("preview: %v", err)
		}
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("llm calls = %d, want 1", got)
	}
	if got := store.puts; got != 1 {
		t.Fatalf("cache puts = %d, want 1", got)
	}
}

func TestDailyBriefAggregatesFavoriteTeamsDeterministically(t *testing.T) {
	var calls atomic.Int32
	var mu sync.Mutex
	seen := map[string]int{}
	llm := fakeLLM(t, func(body string) string {
		mu.Lock()
		defer mu.Unlock()
		name := "unknown"
		for _, candidate := range []string{"Persija", "Persib"} {
			if strings.Contains(body, candidate) {
				name = candidate
			}
		}
		seen[name]++
		return fmt.Sprintf(`{"content":"brief %s"}`, name)
	}, &calls)

	store := newFakeStore()
	repo := &fakeRepo{
		favorites: []FavoriteTeam{
			{TeamID: "persib", TeamName: "Persib"},
			{TeamID: "persija", TeamName: "Persija"},
		},
	}
	repoTeam := map[string]*TeamFacts{
		"persija": sampleTeam("persija", "Persija"),
		"persib":  sampleTeam("persib", "Persib"),
	}
	svc := newTestService(t, store, repo, llm)
	repoTeamAware := &teamRouterRepo{fakeRepo: repo, teams: repoTeam}
	svc.repo = repoTeamAware

	userID := uuid.New()
	brief, err := svc.DailyBrief(context.Background(), userID)
	if err != nil {
		t.Fatalf("daily brief: %v", err)
	}
	date := time.Now().In(wib).Format("2006-01-02")
	if brief.Date != date {
		t.Fatalf("date = %q, want %q", brief.Date, date)
	}
	if len(brief.Briefs) != 2 {
		t.Fatalf("sections = %d, want 2", len(brief.Briefs))
	}
	if brief.Briefs[0].TeamID != "persib" || brief.Briefs[1].TeamID != "persija" {
		t.Fatalf("sections not sorted by team id: %+v", brief.Briefs)
	}
	if brief.Briefs[0].Content != "brief Persib" || brief.Briefs[1].Content != "brief Persija" {
		t.Fatalf("unexpected contents: %+v", brief.Briefs)
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("llm calls = %d, want 2", got)
	}

	// Second request must reuse both per-team caches.
	again, err := svc.DailyBrief(context.Background(), userID)
	if err != nil {
		t.Fatalf("daily brief 2: %v", err)
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("llm calls after cache = %d, want 2", got)
	}
	if len(again.Briefs) != 2 || again.Briefs[0].Content != "brief Persib" {
		t.Fatalf("cache merge mismatch: %+v", again.Briefs)
	}
	wantKeys := map[string]bool{"brief:persija:" + date: true, "brief:persib:" + date: true}
	keys := store.keys()
	if len(keys) != len(wantKeys) {
		t.Fatalf("cache keys = %v", keys)
	}
	for _, key := range keys {
		if !wantKeys[key] {
			t.Fatalf("unexpected cache key %q", key)
		}
	}
}

// teamRouterRepo routes TeamFacts to per-team fixtures.
type teamRouterRepo struct {
	*fakeRepo
	teams map[string]*TeamFacts
}

func (r *teamRouterRepo) TeamFacts(_ context.Context, id string) (*TeamFacts, error) {
	r.teamCall.Add(1)
	if facts, ok := r.teams[id]; ok {
		return facts, nil
	}
	return nil, ErrNotFound
}

func TestServiceUnavailableWithoutLLM(t *testing.T) {
	svc := &Service{cache: newFakeStore(), repo: &fakeRepo{match: sampleFacts()}}
	if _, err := svc.MatchPreview(context.Background(), "m1"); err != ErrUnavailable {
		t.Fatalf("err = %v, want ErrUnavailable", err)
	}
	if _, err := svc.DailyBrief(context.Background(), uuid.New()); err != ErrUnavailable {
		t.Fatalf("err = %v, want ErrUnavailable", err)
	}
	if err := svc.StreamCopilot(context.Background(), "", "halo", func(string) error { return nil }); err != ErrUnavailable {
		t.Fatalf("err = %v, want ErrUnavailable", err)
	}
}
