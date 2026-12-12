package alerts

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
)

const dedupTTL = 24 * time.Hour

// Deduper claims a one-shot delivery slot. Claim returns true when this caller
// owns the slot and the alert should be sent.
type Deduper interface {
	Claim(ctx context.Context, key string, ttl time.Duration) (bool, error)
}

// RedisDeduper uses SET NX so concurrent workers cannot double-send.
type RedisDeduper struct {
	rdb *goredis.Client
}

// NewRedisDeduper builds a deduper. rdb may be nil; Claim then fails closed.
func NewRedisDeduper(rdb *goredis.Client) *RedisDeduper {
	return &RedisDeduper{rdb: rdb}
}

// Claim implements Deduper.
func (d *RedisDeduper) Claim(ctx context.Context, key string, ttl time.Duration) (bool, error) {
	if d == nil || d.rdb == nil {
		return false, errors.New("redis unavailable")
	}
	return d.rdb.SetNX(ctx, key, 1, ttl).Result()
}

// DedupKey builds the Redis key for one rule/match/event triple.
func DedupKey(ruleID uuid.UUID, matchID, eventKey string) string {
	return fmt.Sprintf("wa:sent:%s:%s:%s", ruleID, matchID, eventKey)
}
