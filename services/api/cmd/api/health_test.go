package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

func TestLivenessAlwaysReturns200(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	livenessHandler(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /healthz status = %d, want 200", rec.Code)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal /healthz: %v", err)
	}
	if body["status"] != "ok" {
		t.Fatalf("status = %v, want ok", body["status"])
	}
}

func TestReadinessDisconnectAndRecovery(t *testing.T) {
	var pgDown atomic.Bool
	var redisDown atomic.Bool

	checker := &readinessChecker{
		pingPostgres: func(context.Context) error {
			if pgDown.Load() {
				return errors.New("postgres down")
			}
			return nil
		},
		pingRedis: func(context.Context) error {
			if redisDown.Load() {
				return errors.New("redis down")
			}
			return nil
		},
		redisRequired: false,
		timeout:       200 * time.Millisecond,
	}

	// 1. Both healthy -> 200 ok
	rec := httptest.NewRecorder()
	checker.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("healthy /readyz = %d, want 200", rec.Code)
	}

	// 2. Redis down, Postgres up -> 200 degraded
	redisDown.Store(true)
	rec = httptest.NewRecorder()
	checker.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("degraded redis /readyz = %d, want 200", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"status":"degraded"`) {
		t.Fatalf("expected degraded status, got %s", rec.Body.String())
	}

	// 3. Postgres down -> 503 not_ready (while /healthz stays 200)
	pgDown.Store(true)
	rec = httptest.NewRecorder()
	checker.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("postgres down /readyz = %d, want 503", rec.Code)
	}
	liveRec := httptest.NewRecorder()
	livenessHandler(liveRec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if liveRec.Code != http.StatusOK {
		t.Fatalf("/healthz during pg outage = %d, want 200", liveRec.Code)
	}

	// 4. Recovery -> 200 ok again
	pgDown.Store(false)
	redisDown.Store(false)
	rec = httptest.NewRecorder()
	checker.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("recovered /readyz = %d, want 200", rec.Code)
	}
}

func TestReadinessBoundedTimeout(t *testing.T) {
	checker := &readinessChecker{
		pingPostgres: func(ctx context.Context) error {
			<-ctx.Done()
			return ctx.Err()
		},
		pingRedis: func(context.Context) error { return nil },
		timeout:   60 * time.Millisecond,
	}

	start := time.Now()
	rec := httptest.NewRecorder()
	checker.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/readyz", nil))
	elapsed := time.Since(start)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("timed-out /readyz = %d, want 503", rec.Code)
	}
	if elapsed > 500*time.Millisecond {
		t.Fatalf("/readyz took %v, expected bounded timeout", elapsed)
	}
}

func TestMetricsExpositionLowCardinality(t *testing.T) {
	stats := eventbus.NewOpsStats()
	stats.RecordPoll("eng.1", 120*time.Millisecond, true, time.Unix(1700000000, 0))
	stats.IncFailedWrite()
	stats.IncDroppedSSE()
	stats.SetOldestPendingAlertAge(14.5)

	rec := httptest.NewRecorder()
	stats.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("/metrics status = %d, want 200", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`rondo_ingestion_last_success_timestamp_seconds{league="eng.1"}`,
		`rondo_ingestion_poll_duration_seconds{league="eng.1"}`,
		`rondo_db_failed_writes_total 1`,
		`rondo_sse_dropped_messages_total 1`,
		`rondo_wa_alert_oldest_pending_age_seconds 14`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("/metrics missing %q in:\n%s", want, body)
		}
	}
}
