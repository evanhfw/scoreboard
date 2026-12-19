package ai

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/evanhfw/scoreboard/services/api/internal/auth"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

// Deps are the shared platform dependencies required by the AI routes.
type Deps struct {
	Metrics *eventbus.OpsStats
	Pool    *pgxpool.Pool
	Redis   *goredis.Client
	Config  config.Config
	Logger  *slog.Logger
}

// RegisterRoutes mounts the AI endpoints under /api/v1/ai.
func RegisterRoutes(r chi.Router, deps Deps) {
	var rdb goredis.UniversalClient
	if deps.Redis != nil {
		rdb = deps.Redis
	}
	h := &handler{
		svc:     New(deps.Config, deps.Pool, rdb, deps.Logger),
		limiter: newRateLimiter(rdb),
		cfg:     deps.Config,
		log:     deps.Logger,
	}
	deps.Metrics.SetAIEnabled(h.svc.Available())
	if h.svc.llm != nil {
		h.svc.llm.record = deps.Metrics.RecordAI
	}
	r.Route("/api/v1/ai", func(r chi.Router) {
		r.Get("/matches/{id}/preview", requireUser(h.preview))
		r.Get("/matches/{id}/catchup", requireUser(h.catchup))
		r.Get("/matches/{id}/recap", requireUser(h.recap))
		r.Get("/daily-brief", h.dailyBrief)
		r.Post("/copilot/stream", h.copilot)
	})
}

type handler struct {
	svc     *Service
	limiter *rateLimiter
	cfg     config.Config
	log     *slog.Logger
}

func (h *handler) logger() *slog.Logger {
	if h.log != nil {
		return h.log
	}
	return slog.Default()
}

func requireUser(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if u, ok := auth.UserFrom(r.Context()); !ok || u == nil {
			httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
			return
		}
		next(w, r)
	}
}

func (h *handler) preview(w http.ResponseWriter, r *http.Request) {
	sum, err := h.svc.MatchPreview(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sum)
}

func (h *handler) catchup(w http.ResponseWriter, r *http.Request) {
	sum, err := h.svc.MatchCatchup(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sum)
}

func (h *handler) recap(w http.ResponseWriter, r *http.Request) {
	sum, err := h.svc.MatchRecap(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, sum)
}

func (h *handler) dailyBrief(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.UserFrom(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	userID, err := user.UUID()
	if err != nil {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}
	brief, err := h.svc.DailyBrief(r.Context(), userID)
	if err != nil {
		h.fail(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, brief)
}

type copilotRequest struct {
	Query   string `json:"query"`
	MatchID string `json:"match_id"`
}

func (h *handler) copilot(w http.ResponseWriter, r *http.Request) {
	var req copilotRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_body", "Body permintaan tidak valid.")
		return
	}
	req.Query = strings.TrimSpace(req.Query)
	if req.Query == "" || len(req.Query) > 500 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_body", "Query wajib diisi (maksimal 500 karakter).")
		return
	}

	user, ok := auth.UserFrom(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return
	}

	// Tighter input cap for PUBLIC users so stack traces / code blocks cannot be pasted.
	maxQueryLen := 240
	dailyLimit := h.cfg.CopilotLimitPub
	burstLimit := h.cfg.CopilotBurstPub
	maxTokens := int64(h.cfg.CopilotMaxTokPub)
	if user.IsVIP() {
		maxQueryLen = 500
		dailyLimit = h.cfg.CopilotLimitVIP
		burstLimit = h.cfg.CopilotBurstVIP
		maxTokens = int64(h.cfg.CopilotMaxTokVIP)
	}
	if len(req.Query) > maxQueryLen {
		httpx.WriteError(w, http.StatusBadRequest, "query_too_long", fmt.Sprintf("Query maksimal %d karakter untuk akun kamu.", maxQueryLen))
		return
	}
	if !h.svc.Available() {
		httpx.WriteError(w, http.StatusServiceUnavailable, "ai_unavailable", "Layanan AI sedang tidak tersedia.")
		return
	}

	// 1. Per-user burst rate limit (per minute)
	if allowed, retryAfter := h.limiter.AllowMinute(r.Context(), user.ID, burstLimit); !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retryAfter.Seconds()))))
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Terlalu banyak permintaan dalam 1 menit. Tunggu sebentar.")
		return
	}

	// 2. Per-user role daily limit
	allowed, remaining, retryAfter := h.limiter.AllowDaily(r.Context(), "user", user.ID, dailyLimit)
	if !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retryAfter.Seconds()))))
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Kuota Copilot harian habis. Coba lagi besok.")
		return
	}

	// 3. Per-IP daily limit (prevents multi-account OTP abuse)
	if ip := clientIP(r, h.cfg.TrustProxy); ip != "" {
		if okIP, _, retryIP := h.limiter.AllowDaily(r.Context(), "ip", ip, h.cfg.CopilotLimitIP); !okIP {
			w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retryIP.Seconds()))))
			httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Kuota Copilot harian untuk jaringan ini habis. Coba lagi besok.")
			return
		}
	}

	// 4. Global daily budget cap
	if okGlobal, _, retryGlobal := h.limiter.AllowDaily(r.Context(), "global", "all", h.cfg.CopilotLimitGlobal); !okGlobal {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(retryGlobal.Seconds()))))
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Kuota Copilot global hari ini sudah tercapai. Coba lagi besok.")
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		httpx.WriteError(w, http.StatusInternalServerError, "streaming_unsupported", "Server tidak mendukung streaming.")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	if dailyLimit > 0 {
		w.Header().Set("X-RateLimit-Limit", strconv.Itoa(dailyLimit))
		w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
	}
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	// Zero-token pre-filter for obvious coding / jailbreak abuse.
	if blocked, reason := checkCopilotQuery(req.Query); blocked {
		h.logger().Info("ai_copilot_query_blocked", "user_id", user.ID, "reason", reason)
		_ = writeSSE(w, "token", map[string]string{"token": copilotRefusalMessage})
		_ = writeSSE(w, "done", struct{}{})
		flusher.Flush()
		return
	}

	err := h.svc.StreamCopilotWithLimit(r.Context(), req.MatchID, req.Query, maxTokens, func(token string) error {
		if err := writeSSE(w, "token", map[string]string{"token": token}); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	})
	if err != nil {
		if errors.Is(err, errOutputBlocked) {
			h.logger().Info("ai_copilot_output_blocked", "user_id", user.ID)
			_ = writeSSE(w, "error", httpx.APIError{Error: "off_topic", Message: copilotRefusalMessage})
		} else if errors.Is(err, ErrUnavailable) {
			_ = writeSSE(w, "error", httpx.APIError{Error: "ai_unavailable", Message: "Layanan AI sedang tidak tersedia."})
		} else {
			h.logger().Warn("ai_copilot_stream_failed", "err", err)
			_ = writeSSE(w, "error", httpx.APIError{Error: "ai_stream_failed", Message: "Terjadi kesalahan saat menghasilkan jawaban."})
		}
		flusher.Flush()
		return
	}
	_ = writeSSE(w, "done", struct{}{})
	flusher.Flush()
}

func clientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			parts := strings.Split(xff, ",")
			if last := strings.TrimSpace(parts[len(parts)-1]); last != "" {
				return last
			}
		}
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

func writeSSE(w http.ResponseWriter, event string, data any) error {
	payload, err := json.Marshal(data)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, payload)
	return err
}

func (h *handler) fail(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrUnavailable):
		httpx.WriteError(w, http.StatusServiceUnavailable, "ai_unavailable", "Layanan AI sedang tidak tersedia.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Data tidak ditemukan.")
	case errors.Is(err, ErrNotFinished):
		httpx.WriteError(w, http.StatusConflict, "not_finished", "Recap hanya tersedia setelah pertandingan selesai.")
	default:
		h.logger().Error("ai_request_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Terjadi kesalahan pada server.")
	}
}
