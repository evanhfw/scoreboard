package ai

import (
	"context"
	"testing"
)

func TestRateLimiterInMemoryFallback(t *testing.T) {
	l := newRateLimiter(nil)
	ctx := context.Background()

	for i := 0; i < 3; i++ {
		if ok, _ := l.Allow(ctx, "user-1", 3); !ok {
			t.Fatalf("call %d denied, want allowed", i+1)
		}
	}
	ok, retryAfter := l.Allow(ctx, "user-1", 3)
	if ok {
		t.Fatal("fourth call allowed, want denied")
	}
	if retryAfter <= 0 {
		t.Fatalf("retryAfter = %v, want > 0", retryAfter)
	}

	// Other users keep their own quota.
	if ok, _ := l.Allow(ctx, "user-2", 3); !ok {
		t.Fatal("second user denied")
	}
}

func TestRateLimiterZeroLimitIsUnlimited(t *testing.T) {
	l := newRateLimiter(nil)
	for i := 0; i < 100; i++ {
		if ok, _ := l.Allow(context.Background(), "user-1", 0); !ok {
			t.Fatal("zero limit should not block")
		}
	}
}
