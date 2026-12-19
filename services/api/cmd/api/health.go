package main

import (
	"context"
	"net/http"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

const readinessCheckTimeout = 2 * time.Second

type readinessChecker struct {
	pingPostgres  func(ctx context.Context) error
	pingRedis     func(ctx context.Context) error
	redisRequired bool
	timeout       time.Duration
}

// livenessHandler reports process liveness without blocking on external dependencies.
func livenessHandler(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"status": "ok",
	})
}

// readinessHandler checks required dependencies within a bounded timeout and returns
// HTTP 503 when a required dependency is unavailable.
//
// Dependency policy:
//   - PostgreSQL is required for all core match, analytics, auth, user, and outbox routes.
//   - Redis is optional/degraded by default: read-only match/analytics routes and Postgres-backed
//     sessions continue working without Redis, while caching, copilot rate-limiting, and
//     cross-replica SSE fan-out run degraded unless redisRequired is enabled.
func (c *readinessChecker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	timeout := c.timeout
	if timeout <= 0 {
		timeout = readinessCheckTimeout
	}
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()

	pgStatus := "ok"
	if c.pingPostgres == nil || c.pingPostgres(ctx) != nil {
		pgStatus = "down"
	}

	redisStatus := "ok"
	if c.pingRedis == nil || c.pingRedis(ctx) != nil {
		if c.redisRequired {
			redisStatus = "down"
		} else {
			redisStatus = "degraded"
		}
	}

	ready := pgStatus == "ok" && (!c.redisRequired || redisStatus == "ok")
	statusCode := http.StatusOK
	topStatus := "ok"
	if !ready {
		statusCode = http.StatusServiceUnavailable
		topStatus = "not_ready"
	} else if redisStatus == "degraded" {
		topStatus = "degraded"
	}

	httpx.WriteJSON(w, statusCode, map[string]any{
		"status":   topStatus,
		"postgres": pgStatus,
		"redis":    redisStatus,
		"degraded_without_redis": []string{
			"GET /api/v1/matches (uncached)",
			"GET /api/v1/matches/{id} (uncached)",
			"GET /api/v1/leagues/{id}/standings",
			"GET /api/v1/leagues/{id}/leaders",
			"GET /api/v1/teams/{id}",
			"GET /api/v1/players/{id}",
			"GET /api/v1/auth/me (Postgres session fallback)",
		},
	})
}
