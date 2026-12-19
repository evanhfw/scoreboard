// Package ai implements shared AI summaries and the ephemeral copilot stream.
package ai

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
	"golang.org/x/sync/singleflight"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
)

// ErrNotFinished means a recap was requested before the match ended.
var ErrNotFinished = errors.New("match_not_finished")

const (
	catchupTTL = 24 * time.Hour
	briefTTL   = 48 * time.Hour
)

// Service generates and caches AI summaries.
type Service struct {
	llm   *Client
	cache SummaryStore
	repo  ContextStore
	cfg   config.Config
	log   *slog.Logger
	sf    singleflight.Group
}

// New builds a service backed by Postgres and optional Redis.
func New(cfg config.Config, pool *pgxpool.Pool, rdb goredis.UniversalClient, log *slog.Logger) *Service {
	s := &Service{llm: NewClient(cfg), cfg: cfg, log: log}
	if pool != nil {
		s.cache = NewDBSummaryStore(pool, rdb)
		s.repo = NewDBStore(pool)
	}
	return s
}

// Available reports whether the LLM endpoint and grounding store are configured.
func (s *Service) Available() bool {
	return s != nil && s.llm != nil && s.cache != nil && s.repo != nil
}

func (s *Service) logger() *slog.Logger {
	if s.log != nil {
		return s.log
	}
	return slog.Default()
}

func expiresIn(d time.Duration) *time.Time {
	t := time.Now().Add(d)
	return &t
}

func (s *Service) summary(ctx context.Context, key, summaryType, entityID string, expiresAt *time.Time, gen func(context.Context) (string, error)) (*Summary, error) {
	val, err, _ := s.sf.Do(key, func() (any, error) {
		cached, ok, err := s.cache.Get(ctx, key)
		if err != nil {
			s.logger().Warn("ai_cache_read_failed", "key", key, "err", err)
		} else if ok {
			return &cached.Summary, nil
		}

		content, err := gen(ctx)
		if err != nil {
			return nil, err
		}
		sum := Summary{
			Type:        summaryType,
			EntityID:    entityID,
			Content:     content,
			Model:       s.llm.model,
			GeneratedAt: time.Now().UTC(),
		}
		if err := s.cache.Put(ctx, key, CachedSummary{Summary: sum, ExpiresAt: expiresAt}); err != nil {
			s.logger().Warn("ai_cache_write_failed", "key", key, "err", err)
		}
		return &sum, nil
	})
	if err != nil {
		return nil, err
	}
	return val.(*Summary), nil
}

// MatchPreview returns the shared pre-match preview for one match.
func (s *Service) MatchPreview(ctx context.Context, matchID string) (*Summary, error) {
	if !s.Available() {
		return nil, ErrUnavailable
	}
	return s.summary(ctx, "preview:"+matchID, "preview", matchID, nil, func(ctx context.Context) (string, error) {
		facts, err := s.repo.MatchFacts(ctx, matchID)
		if err != nil {
			return "", err
		}
		return s.complete(ctx, summarySystemPrompt, previewPrompt(renderMatchFacts(facts)))
	})
}

// MatchCatchup returns a live catch-up summary keyed by score and 10-minute bucket.
func (s *Service) MatchCatchup(ctx context.Context, matchID string) (*Summary, error) {
	if !s.Available() {
		return nil, ErrUnavailable
	}
	facts, err := s.repo.MatchFacts(ctx, matchID)
	if err != nil {
		return nil, err
	}
	m := facts.Match
	key := fmt.Sprintf("catchup:%s:%d-%d:%d", matchID, m.HomeScore, m.AwayScore, minuteBucket(m.Minute))
	return s.summary(ctx, key, "catchup", matchID, expiresIn(catchupTTL), func(ctx context.Context) (string, error) {
		return s.complete(ctx, summarySystemPrompt, catchupPrompt(renderMatchFacts(facts)))
	})
}

// MatchRecap returns the permanent post-match recap. It is only generated after FT.
func (s *Service) MatchRecap(ctx context.Context, matchID string) (*Summary, error) {
	if !s.Available() {
		return nil, ErrUnavailable
	}
	return s.summary(ctx, "recap:"+matchID, "recap", matchID, nil, func(ctx context.Context) (string, error) {
		facts, err := s.repo.MatchFacts(ctx, matchID)
		if err != nil {
			return "", err
		}
		if facts.Match.Status != "FINISHED" {
			return "", ErrNotFinished
		}
		return s.complete(ctx, summarySystemPrompt, recapPrompt(renderMatchFacts(facts)))
	})
}

// DailyBrief builds one brief per favorite team (shared across users) and merges deterministically.
func (s *Service) DailyBrief(ctx context.Context, userID uuid.UUID) (*DailyBrief, error) {
	if !s.Available() {
		return nil, ErrUnavailable
	}
	now := time.Now().In(wib)
	date := now.Format("2006-01-02")

	favorites, err := s.repo.FavoriteTeams(ctx, userID)
	if err != nil {
		return nil, err
	}
	brief := &DailyBrief{Date: date, Briefs: []DailyBriefSection{}}
	for _, team := range sortedFavorites(favorites) {
		key := fmt.Sprintf("brief:%s:%s", team.TeamID, date)
		summary, err := s.summary(ctx, key, "daily_brief", team.TeamID, expiresIn(briefTTL), func(ctx context.Context) (string, error) {
			facts, err := s.repo.TeamFacts(ctx, team.TeamID)
			if err != nil {
				return "", err
			}
			return s.complete(ctx, summarySystemPrompt, briefPrompt(renderTeamFacts(facts)))
		})
		if err != nil {
			return nil, err
		}
		brief.Briefs = append(brief.Briefs, DailyBriefSection{
			TeamID:   team.TeamID,
			TeamName: team.TeamName,
			Content:  summary.Content,
		})
	}
	return brief, nil
}

// Complete runs one grounded completion and extracts its content.
func (s *Service) complete(ctx context.Context, system, user string) (string, error) {
	raw, err := s.llm.Complete(ctx, system, user)
	if err != nil {
		return "", err
	}
	return extractContent(raw), nil
}

// StreamCopilot grounds the query and streams the answer token by token.
func (s *Service) StreamCopilot(ctx context.Context, matchID, query string, onToken func(string) error) error {
	return s.StreamCopilotWithLimit(ctx, matchID, query, 0, onToken)
}

// StreamCopilotWithLimit grounds the query, applies output guardrails and a max
// token cap, and streams the answer token by token.
func (s *Service) StreamCopilotWithLimit(ctx context.Context, matchID, query string, maxTokens int64, onToken func(string) error) error {
	if !s.Available() {
		return ErrUnavailable
	}
	contextText, err := s.copilotContext(ctx, matchID)
	if err != nil {
		return err
	}
	guard := newOutputGuard(onToken)
	return s.llm.StreamWithLimit(ctx, copilotSystemPrompt, copilotPrompt(contextText, query), maxTokens, guard.Write)
}

func (s *Service) copilotContext(ctx context.Context, matchID string) (string, error) {
	if matchID != "" {
		facts, err := s.repo.MatchFacts(ctx, matchID)
		if errors.Is(err, ErrNotFound) {
			return "Data pertandingan tidak ditemukan.", nil
		}
		if err != nil {
			return "", err
		}
		return renderMatchFacts(facts), nil
	}
	now := time.Now().In(wib)
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, wib)
	matches, err := s.repo.TodayMatches(ctx, start.UTC(), start.Add(24*time.Hour).UTC())
	if err != nil {
		return "", err
	}
	if len(matches) == 0 {
		return "", nil
	}
	return "Pertandingan hari ini:\n" + renderMatchBriefs(matches), nil
}

// rateLimiter is a multi-window counter (daily + per-minute burst) with Redis
// and in-memory fallback.
type rateLimiter struct {
	rdb goredis.UniversalClient
	mu  sync.Mutex
	mem map[string]memCounter
}

type memCounter struct {
	bucket string
	count  int
}

func newRateLimiter(rdb goredis.UniversalClient) *rateLimiter {
	return &rateLimiter{rdb: rdb, mem: map[string]memCounter{}}
}

// Allow increments the user's daily counter and reports whether the call is allowed.
func (l *rateLimiter) Allow(ctx context.Context, userID string, limit int) (bool, time.Duration) {
	allowed, _, retryAfter := l.AllowDaily(ctx, "user", userID, limit)
	return allowed, retryAfter
}

// AllowDaily increments a scoped daily counter (WIB calendar day) and returns
// whether the call is allowed, remaining quota, and time until reset.
func (l *rateLimiter) AllowDaily(ctx context.Context, scope, id string, limit int) (bool, int, time.Duration) {
	if limit <= 0 {
		return true, 0, 0
	}
	now := time.Now().In(wib)
	day := now.Format("2006-01-02")
	nextDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, wib).Add(24 * time.Hour)
	retryAfter := time.Until(nextDay)

	if l.rdb != nil {
		key := fmt.Sprintf("ai:copilot:%s:%s:%s", scope, id, day)
		count, err := l.rdb.Incr(ctx, key).Result()
		if err == nil {
			if count == 1 {
				_ = l.rdb.ExpireAt(ctx, key, now.Add(retryAfter)).Err()
			}
			rem := max(0, limit-int(count))
			return count <= int64(limit), rem, retryAfter
		}
	}

	memKey := scope + ":" + id
	l.mu.Lock()
	defer l.mu.Unlock()
	entry := l.mem[memKey]
	if entry.bucket != day {
		entry = memCounter{bucket: day}
	}
	entry.count++
	l.mem[memKey] = entry
	rem := max(0, limit-entry.count)
	return entry.count <= limit, rem, retryAfter
}

// AllowMinute increments a per-minute burst counter for the given identifier.
func (l *rateLimiter) AllowMinute(ctx context.Context, id string, limit int) (bool, time.Duration) {
	if limit <= 0 {
		return true, 0
	}
	now := time.Now().UTC()
	bucket := now.Format("2006-01-02T15:04")
	retryAfter := time.Until(now.Truncate(time.Minute).Add(time.Minute))

	if l.rdb != nil {
		key := fmt.Sprintf("ai:copilot:burst:%s:%s", id, bucket)
		count, err := l.rdb.Incr(ctx, key).Result()
		if err == nil {
			if count == 1 {
				_ = l.rdb.Expire(ctx, key, time.Minute+5*time.Second).Err()
			}
			return count <= int64(limit), retryAfter
		}
	}

	memKey := "burst:" + id
	l.mu.Lock()
	defer l.mu.Unlock()
	entry := l.mem[memKey]
	if entry.bucket != bucket {
		entry = memCounter{bucket: bucket}
	}
	entry.count++
	l.mem[memKey] = entry
	return entry.count <= limit, retryAfter
}
