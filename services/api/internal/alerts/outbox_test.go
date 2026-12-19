package alerts

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

type memOutbox struct {
	mu   sync.Mutex
	jobs map[uuid.UUID]*alertsdb.WAAlertOutboxJob
	keys map[string]uuid.UUID
}

func newMemOutbox() *memOutbox {
	return &memOutbox{
		jobs: make(map[uuid.UUID]*alertsdb.WAAlertOutboxJob),
		keys: make(map[string]uuid.UUID),
	}
}

func (m *memOutbox) EnqueueWAAlertOutbox(_ context.Context, arg alertsdb.EnqueueWAAlertOutboxParams) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, exists := m.keys[arg.DedupKey]; exists {
		return 0, nil
	}
	id := uuid.New()
	now := arg.NextAttemptAt
	if now.IsZero() {
		now = time.Now().UTC()
	}
	maxAtt := arg.MaxAttempts
	if maxAtt <= 0 {
		maxAtt = defaultMaxAttempts
	}
	m.jobs[id] = &alertsdb.WAAlertOutboxJob{
		ID:            id,
		DedupKey:      arg.DedupKey,
		RuleID:        arg.RuleID,
		MatchID:       arg.MatchID,
		EventKey:      arg.EventKey,
		PhoneE164:     arg.PhoneE164,
		Body:          arg.Body,
		Status:        "PENDING",
		Attempts:      0,
		MaxAttempts:   maxAtt,
		NextAttemptAt: now,
		ExpiresAt:     arg.ExpiresAt,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	m.keys[arg.DedupKey] = id
	return 1, nil
}

func (m *memOutbox) ClaimWAAlert(_ context.Context, now time.Time) (alertsdb.WAAlertOutboxJob, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		if j.Status == "PENDING" && !j.NextAttemptAt.After(now) {
			j.NextAttemptAt = now.Add(time.Minute)
			return *j, nil
		}
	}
	return alertsdb.WAAlertOutboxJob{}, pgx.ErrNoRows
}

func (m *memOutbox) MarkWAAlertDelivered(_ context.Context, job alertsdb.WAAlertOutboxJob, deliveredAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j := m.jobs[job.ID]
	if !j.NextAttemptAt.Equal(job.NextAttemptAt) {
		return pgx.ErrNoRows
	}
	j.Status = "DELIVERED"
	j.Attempts++
	j.DeliveredAt = &deliveredAt
	j.UpdatedAt = deliveredAt
	return nil
}

func (m *memOutbox) MarkWAAlertRetry(_ context.Context, job alertsdb.WAAlertOutboxJob, nextAttemptAt time.Time, lastErr string, updatedAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j := m.jobs[job.ID]
	if !j.NextAttemptAt.Equal(job.NextAttemptAt) {
		return pgx.ErrNoRows
	}
	j.Status = "PENDING"
	j.Attempts++
	j.NextAttemptAt = nextAttemptAt
	j.LastError = lastErr
	j.UpdatedAt = updatedAt
	return nil
}

func (m *memOutbox) MarkWAAlertFailed(_ context.Context, job alertsdb.WAAlertOutboxJob, lastErr string, updatedAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j := m.jobs[job.ID]
	if !j.NextAttemptAt.Equal(job.NextAttemptAt) {
		return pgx.ErrNoRows
	}
	j.Status = "FAILED"
	j.Attempts++
	j.LastError = lastErr
	j.UpdatedAt = updatedAt
	return nil
}

func (m *memOutbox) MarkWAAlertExpired(_ context.Context, job alertsdb.WAAlertOutboxJob, updatedAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j := m.jobs[job.ID]
	if !j.NextAttemptAt.Equal(job.NextAttemptAt) {
		return pgx.ErrNoRows
	}
	j.Status = "EXPIRED"
	j.UpdatedAt = updatedAt
	return nil
}

func (m *memOutbox) MarkWAAlertAmbiguous(_ context.Context, job alertsdb.WAAlertOutboxJob, lastErr string, updatedAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j := m.jobs[job.ID]
	if !j.NextAttemptAt.Equal(job.NextAttemptAt) {
		return pgx.ErrNoRows
	}
	j.Status = "AMBIGUOUS"
	j.Attempts++
	j.LastError = lastErr
	j.UpdatedAt = updatedAt
	return nil
}

func (m *memOutbox) OldestPendingWAAlertAgeSeconds(_ context.Context, now time.Time) (float64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var oldest float64
	for _, j := range m.jobs {
		if j.Status == "PENDING" {
			age := now.Sub(j.CreatedAt).Seconds()
			if age > oldest {
				oldest = age
			}
		}
	}
	return oldest, nil
}

func newTestOutboxEngine(wahaURL string, outbox OutboxStore, clock func() time.Time) *Engine {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	waha := NewWAHAClient(wahaURL, "test-key", "default", &http.Client{Timeout: 150 * time.Millisecond})
	eng := NewEngine(nil, nil, waha, nil, log)
	eng.SetOutbox(outbox)
	eng.now = clock
	eng.baseBackoff = 5 * time.Second
	eng.maxBackoff = 30 * time.Second
	eng.maxAttempts = 4
	eng.jitter = func(time.Duration) time.Duration { return 0 }
	return eng
}

func TestOutboxRetryAcrossRestartWithIdempotencyKey(t *testing.T) {
	var calls atomic.Int32
	var seenKeys []string
	var keyMu sync.Mutex

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		keyMu.Lock()
		seenKeys = append(seenKeys, r.Header.Get("Idempotency-Key"))
		keyMu.Unlock()
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("waha temporarily unavailable"))
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"id":"ok"}`))
	}))
	defer srv.Close()

	outbox := newMemOutbox()
	now := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	ruleID := uuid.New()
	dedupKey := DedupKey(ruleID, "m1", "goal-1")

	// Enqueue twice -> unique key deduplicates to 1 row.
	n1, _ := outbox.EnqueueWAAlertOutbox(context.Background(), alertsdb.EnqueueWAAlertOutboxParams{
		DedupKey:      dedupKey,
		RuleID:        ruleID,
		MatchID:       "m1",
		EventKey:      "goal-1",
		PhoneE164:     "6281234567890",
		Body:          "[Rondo] GOAL! Home 1-0 Away",
		MaxAttempts:   4,
		NextAttemptAt: now,
	})
	n2, _ := outbox.EnqueueWAAlertOutbox(context.Background(), alertsdb.EnqueueWAAlertOutboxParams{
		DedupKey:      dedupKey,
		RuleID:        ruleID,
		MatchID:       "m1",
		EventKey:      "goal-1",
		PhoneE164:     "6281234567890",
		Body:          "[Rondo] GOAL! Home 1-0 Away",
		MaxAttempts:   4,
		NextAttemptAt: now,
	})
	if n1 != 1 || n2 != 0 {
		t.Fatalf("enqueue counts = %d, %d; want 1, 0", n1, n2)
	}

	// Worker #1 sees 503 -> schedules retry.
	stats := eventbus.NewOpsStats()
	eng1 := newTestOutboxEngine(srv.URL, outbox, func() time.Time { return now })
	eng1.SetMetrics(stats)
	eng1.ProcessOutboxOnce(context.Background())

	job := outbox.jobs[outbox.keys[dedupKey]]
	if job.Status != "PENDING" || job.Attempts != 1 {
		t.Fatalf("after 503: status=%s attempts=%d, want PENDING/1", job.Status, job.Attempts)
	}
	if !job.NextAttemptAt.After(now) {
		t.Fatalf("expected backoff NextAttemptAt > now, got %v", job.NextAttemptAt)
	}

	// Simulate worker restart (brand new Engine instance reading same outbox) after backoff elapses.
	now = job.NextAttemptAt.Add(time.Second)
	eng2 := newTestOutboxEngine(srv.URL, outbox, func() time.Time { return now })
	eng2.ProcessOutboxOnce(context.Background())

	if job.Status != "DELIVERED" || job.Attempts != 2 {
		t.Fatalf("after retry: status=%s attempts=%d, want DELIVERED/2", job.Status, job.Attempts)
	}

	// Further processing must not send a duplicate.
	eng2.ProcessOutboxOnce(context.Background())
	if calls.Load() != 2 {
		t.Fatalf("WAHA calls = %d, want 2", calls.Load())
	}
	if len(seenKeys) != 2 || seenKeys[0] != dedupKey || seenKeys[1] != dedupKey {
		t.Fatalf("Idempotency-Key headers = %v, want [%s %s]", seenKeys, dedupKey, dedupKey)
	}
}

func TestOutboxStopsOnPermanent4xx(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte("invalid chatId"))
	}))
	defer srv.Close()

	outbox := newMemOutbox()
	now := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	ruleID := uuid.New()
	key := DedupKey(ruleID, "m2", "goal-2")
	_, _ = outbox.EnqueueWAAlertOutbox(context.Background(), alertsdb.EnqueueWAAlertOutboxParams{
		DedupKey:      key,
		RuleID:        ruleID,
		MatchID:       "m2",
		EventKey:      "goal-2",
		PhoneE164:     "bad-number",
		Body:          "test",
		NextAttemptAt: now,
	})

	eng := newTestOutboxEngine(srv.URL, outbox, func() time.Time { return now })
	eng.ProcessOutboxOnce(context.Background())

	job := outbox.jobs[outbox.keys[key]]
	if job.Status != "FAILED" {
		t.Fatalf("permanent 400 status = %s, want FAILED", job.Status)
	}

	// Second pass must not retry permanent failure.
	now = now.Add(time.Hour)
	eng.ProcessOutboxOnce(context.Background())
	if calls.Load() != 1 {
		t.Fatalf("permanent 400 retried: calls=%d, want 1", calls.Load())
	}
}

func TestOutboxExpiresKickoffAndMarksAmbiguousTimeout(t *testing.T) {
	// Server sleeps past client timeout to simulate ambiguous network timeout.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(500 * time.Millisecond):
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer srv.Close()

	outbox := newMemOutbox()
	now := time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)
	ruleID := uuid.New()

	// 1. Expired kickoff reminder (kickoff already passed).
	pastKickoff := now.Add(-time.Minute)
	expKey := DedupKey(ruleID, "m3", "kickoff15")
	_, _ = outbox.EnqueueWAAlertOutbox(context.Background(), alertsdb.EnqueueWAAlertOutboxParams{
		DedupKey:      expKey,
		RuleID:        ruleID,
		MatchID:       "m3",
		EventKey:      "kickoff15",
		PhoneE164:     "6281234567890",
		Body:          "kickoff soon",
		NextAttemptAt: now,
		ExpiresAt:     &pastKickoff,
	})

	// 2. Ambiguous timeout job.
	ambKey := DedupKey(ruleID, "m4", "goal-4")
	_, _ = outbox.EnqueueWAAlertOutbox(context.Background(), alertsdb.EnqueueWAAlertOutboxParams{
		DedupKey:      ambKey,
		RuleID:        ruleID,
		MatchID:       "m4",
		EventKey:      "goal-4",
		PhoneE164:     "6281234567890",
		Body:          "goal!",
		NextAttemptAt: now,
	})

	eng := newTestOutboxEngine(srv.URL, outbox, func() time.Time { return now })
	eng.ProcessOutboxOnce(context.Background())

	if got := outbox.jobs[outbox.keys[expKey]].Status; got != "EXPIRED" {
		t.Fatalf("expired kickoff status = %s, want EXPIRED", got)
	}
	if got := outbox.jobs[outbox.keys[ambKey]].Status; got != "AMBIGUOUS" {
		t.Fatalf("ambiguous timeout status = %s, want AMBIGUOUS", got)
	}
}
