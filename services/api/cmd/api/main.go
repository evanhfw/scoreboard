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
	"github.com/pitchpulse/api/internal/platform/config"
	"github.com/pitchpulse/api/internal/platform/db"
	"github.com/pitchpulse/api/internal/platform/eventbus"
	"github.com/pitchpulse/api/internal/platform/httpx"
	"github.com/pitchpulse/api/internal/platform/logger"
	"github.com/pitchpulse/api/internal/platform/redis"
)

func main() {
	cfg := config.Load()
	log := logger.New()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Warn("postgres_unavailable_at_startup", "err", err)
	} else {
		defer pool.Close()
	}

	rdb, err := redis.NewClient(ctx, cfg.RedisAddr)
	if err != nil {
		log.Warn("redis_unavailable_at_startup", "err", err)
	} else {
		defer rdb.Close()
	}

	_ = eventbus.New(64)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(logger.Middleware(log))

	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		pgStatus := "down"
		if pool != nil && pool.Ping(r.Context()) == nil {
			pgStatus = "ok"
		}
		redisStatus := "down"
		if rdb != nil && rdb.Ping(r.Context()).Err() == nil {
			redisStatus = "ok"
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]any{
			"status":   "ok",
			"postgres": pgStatus,
			"redis":    redisStatus,
		})
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Info("api_listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Error("api_server_error", "err", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
