package ai

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/pitchpulse/api/internal/auth"
	"github.com/pitchpulse/api/internal/platform/config"
	"github.com/pitchpulse/api/internal/platform/httpx"
)

// Deps are the shared platform dependencies required by the AI routes.
type Deps struct {
	Pool   *pgxpool.Pool
	Redis  *goredis.Client
	Config config.Config
	Logger *slog.Logger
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
	r.Route("/api/v1/ai", func(r chi.Router) {
		r.Get("/matches/{id}/preview", h.preview)
		r.Get("/matches/{id}/catchup", h.catchup)
		r.Get("/matches/{id}/recap", h.recap)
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
	if !h.svc.Available() {
		httpx.WriteError(w, http.StatusServiceUnavailable, "ai_unavailable", "Layanan AI sedang tidak tersedia.")
		return
	}

	limit := h.cfg.CopilotLimitPub
	if user.IsVIP() {
		limit = h.cfg.CopilotLimitVIP
	}
	allowed, retryAfter := h.limiter.Allow(r.Context(), user.ID, limit)
	if !allowed {
		w.Header().Set("Retry-After", strconv.Itoa(int(retryAfter.Seconds())))
		httpx.WriteError(w, http.StatusTooManyRequests, "rate_limited", "Kuota Copilot harian habis. Coba lagi besok.")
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
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	err := h.svc.StreamCopilot(r.Context(), req.MatchID, req.Query, func(token string) error {
		if err := writeSSE(w, "token", map[string]string{"token": token}); err != nil {
			return err
		}
		flusher.Flush()
		return nil
	})
	if err != nil {
		if errors.Is(err, ErrUnavailable) {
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
