//go:build integration

package eventbus

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func TestRedisBridgeTwoReplicasFanOut(t *testing.T) {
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

	runCtx, stop := context.WithCancel(context.Background())
	defer stop()

	ch := "rondo:test:events:" + time.Now().Format("150405.000000")
	busA := New(32)
	busB := New(32)
	bridgeA := NewRedisBridge(rdb, busA, ch, "replica-a", nil)
	bridgeB := NewRedisBridge(rdb, busB, ch, "replica-b", nil)
	go func() { _ = bridgeA.Run(runCtx) }()
	go func() { _ = bridgeB.Run(runCtx) }()

	statesA, unsubA := busA.SubscribeStates()
	defer unsubA()
	statesB, unsubB := busB.SubscribeStates()
	defer unsubB()

	time.Sleep(150 * time.Millisecond)

	want := MatchStateUpdated{
		MatchID:   "replica-m1",
		Status:    "LIVE",
		Minute:    "55'",
		HomeScore: 2,
		AwayScore: 1,
		Revision:  9,
	}
	bridgeA.PublishState(want)

	select {
	case got := <-statesA:
		if got.MatchID != want.MatchID || got.Revision != want.Revision {
			t.Fatalf("replica A got %+v, want %+v", got, want)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("replica A did not receive state")
	}

	select {
	case got := <-statesB:
		if got.MatchID != want.MatchID || got.HomeScore != want.HomeScore || got.Revision != want.Revision {
			t.Fatalf("replica B got %+v, want %+v", got, want)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("replica B did not receive state across Redis bridge")
	}

	select {
	case dup := <-statesA:
		t.Fatalf("replica A got duplicate echo: %+v", dup)
	case <-time.After(150 * time.Millisecond):
	}
}
