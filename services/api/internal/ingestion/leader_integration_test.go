//go:build integration

package ingestion

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func TestRedisLeaderLockSinglePollerAndFailover(t *testing.T) {
	addr := os.Getenv("TEST_REDIS_ADDR")
	if addr == "" {
		t.Skip("TEST_REDIS_ADDR not set")
	}
	rdb := redis.NewClient(&redis.Options{Addr: addr})
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		_ = rdb.Close()
		t.Fatalf("redis unavailable: %v", err)
	}
	defer func() { _ = rdb.Close() }()

	leaderA := NewRedisLeaderLock(rdb, "replica-a-"+time.Now().Format("150405.000000"), 2*time.Second)
	leaderB := NewRedisLeaderLock(rdb, "replica-b-"+time.Now().Format("150405.000000"), 2*time.Second)

	okA, err := leaderA.AcquireOrRenew(ctx)
	if err != nil || !okA {
		t.Fatalf("leaderA acquire = (%v, %v), want (true, nil)", okA, err)
	}
	okB, err := leaderB.AcquireOrRenew(ctx)
	if err != nil || okB {
		t.Fatalf("leaderB should not acquire while leaderA holds lock: (%v, %v)", okB, err)
	}

	if err := leaderA.Release(ctx); err != nil {
		t.Fatalf("leaderA release: %v", err)
	}
	okB, err = leaderB.AcquireOrRenew(ctx)
	if err != nil || !okB {
		t.Fatalf("leaderB failover acquire = (%v, %v), want (true, nil)", okB, err)
	}
	_ = leaderB.Release(ctx)
}
