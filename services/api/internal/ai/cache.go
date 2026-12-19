package ai

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/aidb"
)

// Summary is the API response shape for every cached AI feature.
type Summary struct {
	Type        string    `json:"type"`
	EntityID    string    `json:"entity_id"`
	Content     string    `json:"content"`
	Model       string    `json:"model"`
	GeneratedAt time.Time `json:"generated_at"`
}

// CachedSummary is a Summary plus its cache expiry (nil means permanent).
type CachedSummary struct {
	Summary
	ExpiresAt *time.Time
}

// SummaryStore persists shared AI summaries (Postgres with optional Redis hot cache).
type SummaryStore interface {
	Get(ctx context.Context, key string) (*CachedSummary, bool, error)
	Put(ctx context.Context, key string, s CachedSummary) error
}

const redisSummaryPrefix = "ai:summary:"

// DBSummaryStore implements SummaryStore with ai_summaries + Redis.
type DBSummaryStore struct {
	q   *aidb.Queries
	rdb goredis.UniversalClient
}

// NewDBSummaryStore builds a summary store. rdb may be nil to disable Redis.
func NewDBSummaryStore(pool *pgxpool.Pool, rdb goredis.UniversalClient) *DBSummaryStore {
	return &DBSummaryStore{q: aidb.New(pool), rdb: rdb}
}

func (s *DBSummaryStore) Get(ctx context.Context, key string) (*CachedSummary, bool, error) {
	if s.rdb != nil {
		if raw, err := s.rdb.Get(ctx, redisSummaryPrefix+key).Bytes(); err == nil {
			var cached CachedSummary
			if json.Unmarshal(raw, &cached) == nil {
				return &cached, true, nil
			}
		}
	}

	row, err := s.q.GetCachedSummary(ctx, key)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}

	cached := &CachedSummary{}
	if err := json.Unmarshal(row.PayloadJson, &cached.Summary); err != nil {
		return nil, false, err
	}
	if row.ExpiresAt.Valid {
		if !row.ExpiresAt.Time.After(time.Now()) {
			return nil, false, nil
		}
		expires := row.ExpiresAt.Time
		cached.ExpiresAt = &expires
	}

	if s.rdb != nil {
		if payload, err := json.Marshal(cached); err == nil {
			_ = s.rdb.Set(ctx, redisSummaryPrefix+key, payload, hotCacheTTL(cached.Type)).Err()
		}
	}
	return cached, true, nil
}

func (s *DBSummaryStore) Put(ctx context.Context, key string, cached CachedSummary) error {
	payload, err := json.Marshal(cached.Summary)
	if err != nil {
		return err
	}
	var expires pgtype.Timestamptz
	if cached.ExpiresAt != nil {
		expires = pgtype.Timestamptz{Time: *cached.ExpiresAt, Valid: true}
	}
	if err := s.q.UpsertAISummary(ctx, aidb.UpsertAISummaryParams{
		CacheKey:    key,
		SummaryType: cached.Type,
		EntityID:    cached.EntityID,
		PayloadJson: payload,
		Model:       cached.Model,
		ExpiresAt:   expires,
	}); err != nil {
		return err
	}
	if s.rdb != nil {
		if raw, err := json.Marshal(cached); err == nil {
			_ = s.rdb.Set(ctx, redisSummaryPrefix+key, raw, hotCacheTTL(cached.Type)).Err()
		}
	}
	return nil
}

// hotCacheTTL bounds how long a summary lives only in Redis; Postgres stays authoritative.
func hotCacheTTL(summaryType string) time.Duration {
	switch summaryType {
	case "catchup":
		return 15 * time.Minute
	default:
		return 6 * time.Hour
	}
}
