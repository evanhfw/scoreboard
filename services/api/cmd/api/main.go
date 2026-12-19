package main

import (
	"context"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/ai"
	"github.com/evanhfw/scoreboard/services/api/internal/alerts"
	"github.com/evanhfw/scoreboard/services/api/internal/analytics"
	"github.com/evanhfw/scoreboard/services/api/internal/auth"
	"github.com/evanhfw/scoreboard/services/api/internal/ingestion"
	"github.com/evanhfw/scoreboard/services/api/internal/matches"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/logger"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/redis"
	"github.com/evanhfw/scoreboard/services/api/internal/realtime"
	"github.com/evanhfw/scoreboard/services/api/internal/users"
)

func main() {
	cfg := config.Load()
	log := logger.New()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("postgres_unavailable", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	rdb, err := redis.NewClient(ctx, cfg.RedisAddr)
	if err != nil {
		log.Warn("redis_unavailable_starting_degraded", "err", err)
		rdb = nil
	} else {
		defer func() { _ = rdb.Close() }()
	}

	reg := eventbus.NewOpsStats()
	bus := eventbus.New(256)
	bus.SetOnDrop(reg.IncDroppedSSE)
	var publisher ingestion.Publisher = bus
	if rdb != nil {
		bridge := eventbus.NewRedisBridge(rdb, bus, "", uuid.NewString(), log)
		go func() {
			if err := bridge.Run(ctx); err != nil && ctx.Err() == nil {
				log.Warn("eventbus_redis_bridge_stopped", "err", err)
			}
		}()
		publisher = bridge
	}

	sessions := auth.NewSessions(pool, rdb)

	// Background consumers: SSE fan-out, VIP WA alerts, adaptive ESPN ingestion.
	hub := realtime.NewHub(bus)
	hub.SetOnDrop(reg.IncDroppedSSE)
	go hub.Run(ctx)

	waha := alerts.NewWAHAClient(cfg.WAHABaseURL, cfg.WAHAAPIKey, cfg.WAHASession, nil)
	alertEngine := alerts.NewEngine(alertsdb.New(pool), bus, waha, alerts.NewRedisDeduper(rdb), log)
	alertEngine.SetMetrics(reg)
	go alertEngine.Run(ctx)

	poller, err := ingestion.NewPoller(cfg, pool, publisher, log)
	if err != nil {
		log.Warn("ingestion_disabled", "err", err)
	} else {
		poller.SetMetrics(reg)
		poller.SetTxCommitHook(alertEngine.EnqueueForMatchTx)
		if rdb != nil {
			poller.SetLeaderElector(ingestion.NewRedisLeaderLock(rdb, uuid.NewString(), 45*time.Second))
			poller.SetMatchInvalidator(func(invCtx context.Context, matchID string) {
				matches.InvalidateMatchDetail(invCtx, rdb, matchID)
			})
		}
		go poller.Run(ctx)
	}

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Recoverer)
	r.Use(logger.Middleware(log))

	readiness := &readinessChecker{
		pingPostgres: func(checkCtx context.Context) error {
			return pool.Ping(checkCtx)
		},
		pingRedis: func(checkCtx context.Context) error {
			if rdb == nil {
				return context.DeadlineExceeded
			}
			return rdb.Ping(checkCtx).Err()
		},
	}

	r.Get("/healthz", livenessHandler)
	r.Get("/readyz", readiness.ServeHTTP)
	r.Get("/metrics", reg.Handler())

	r.Group(func(api chi.Router) {
		// Attaches the session user for auth-aware endpoints (users, alerts, AI).
		api.Use(sessions.OptionalAuth)

		auth.RegisterRoutes(api, auth.Deps{
			Pool: pool, Redis: rdb, Sessions: sessions, Config: cfg, Logger: log,
		})
		users.RegisterRoutes(api, users.Deps{
			Pool: pool, Redis: rdb, Sessions: sessions, Config: cfg, Logger: log,
		})
		api.Route("/api/v1", func(v1 chi.Router) {
			matches.RegisterRoutes(v1, matches.Deps{Pool: pool, Redis: rdb, Poller: poller})
			analytics.RegisterRoutes(v1, analytics.Deps{Pool: pool, Poller: poller})
		})
		realtime.RegisterRoutes(api, hub)
		alerts.RegisterRoutes(api, sessions, alertsdb.New(pool), waha, log)
		ai.RegisterRoutes(api, ai.Deps{Metrics: reg, Pool: pool, Redis: rdb, Config: cfg, Logger: log})
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Info("api_listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Error("api_server_error", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
