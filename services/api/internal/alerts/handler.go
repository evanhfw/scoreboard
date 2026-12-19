package alerts

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/auth"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
)

const (
	defaultQuietStart = "01:00"
	defaultQuietEnd   = "05:00"
)

type handler struct {
	q    *alertsdb.Queries
	waha *WAHAClient
	log  *slog.Logger
}

// RegisterRoutes mounts the VIP WA alert CRUD routes, guarded by RequireVIP.
func RegisterRoutes(r chi.Router, sess *auth.Sessions, q *alertsdb.Queries, waha *WAHAClient, log *slog.Logger) {
	if log == nil {
		log = slog.Default()
	}
	h := &handler{q: q, waha: waha, log: log}

	r.Route("/api/v1/vip/wa-alerts", func(r chi.Router) {
		r.Use(sess.RequireVIP)
		r.Get("/", h.list)
		r.Post("/", h.create)
		r.Post("/test", h.sendTest)
		r.Patch("/{id}", h.update)
		r.Delete("/{id}", h.delete)
	})
}

type ruleResponse struct {
	ID            string    `json:"id"`
	PhoneE164     string    `json:"phone_e164"`
	TargetType    string    `json:"target_type"`
	TargetID      string    `json:"target_id"`
	ConditionType string    `json:"condition_type"`
	QuietStart    string    `json:"quiet_start"`
	QuietEnd      string    `json:"quiet_end"`
	IsEnabled     bool      `json:"is_enabled"`
	CreatedAt     time.Time `json:"created_at"`
}

func toRuleResponse(rule alertsdb.WaAlertRule) ruleResponse {
	return ruleResponse{
		ID:            rule.ID.String(),
		PhoneE164:     rule.PhoneE164,
		TargetType:    rule.TargetType,
		TargetID:      rule.TargetID,
		ConditionType: rule.ConditionType,
		QuietStart:    formatClock(rule.QuietStart),
		QuietEnd:      formatClock(rule.QuietEnd),
		IsEnabled:     rule.IsEnabled,
		CreatedAt:     rule.CreatedAt,
	}
}

type ruleInput struct {
	PhoneE164     *string `json:"phone_e164"`
	TargetType    *string `json:"target_type"`
	TargetID      *string `json:"target_id"`
	ConditionType *string `json:"condition_type"`
	QuietStart    *string `json:"quiet_start"`
	QuietEnd      *string `json:"quiet_end"`
	IsEnabled     *bool   `json:"is_enabled"`
}

func (h *handler) list(w http.ResponseWriter, r *http.Request) {
	uid, ok := requestUser(w, r)
	if !ok {
		return
	}
	rules, err := h.q.ListWAAlertRules(r.Context(), uid)
	if err != nil {
		h.log.Warn("wa_rules_list_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Gagal memuat rule alert.")
		return
	}
	out := make([]ruleResponse, 0, len(rules))
	for _, rule := range rules {
		out = append(out, toRuleResponse(rule))
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *handler) create(w http.ResponseWriter, r *http.Request) {
	uid, ok := requestUser(w, r)
	if !ok {
		return
	}
	var in ruleInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "Body JSON tidak valid.")
		return
	}
	if in.PhoneE164 == nil || in.TargetType == nil || in.ConditionType == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "phone_e164, target_type, dan condition_type wajib diisi.")
		return
	}

	phone, err := normalizePhone(*in.PhoneE164)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", err.Error())
		return
	}
	targetType := *in.TargetType
	if !validTargetType(targetType) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "target_type tidak dikenal.")
		return
	}
	conditionType := *in.ConditionType
	if !validConditionType(conditionType) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "condition_type tidak dikenal.")
		return
	}

	quietStart, err := parseClock(valueOr(in.QuietStart, defaultQuietStart))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "quiet_start harus HH:MM.")
		return
	}
	quietEnd, err := parseClock(valueOr(in.QuietEnd, defaultQuietEnd))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "quiet_end harus HH:MM.")
		return
	}

	rule, err := h.q.CreateWAAlertRule(r.Context(), alertsdb.CreateWAAlertRuleParams{
		UserID:        uid,
		PhoneE164:     phone,
		TargetType:    targetType,
		TargetID:      valueOr(in.TargetID, ""),
		ConditionType: conditionType,
		QuietStart:    quietStart,
		QuietEnd:      quietEnd,
		IsEnabled:     in.IsEnabled == nil || *in.IsEnabled,
	})
	if err != nil {
		h.log.Warn("wa_rule_create_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Gagal membuat rule alert.")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, toRuleResponse(rule))
}

func (h *handler) update(w http.ResponseWriter, r *http.Request) {
	uid, ok := requestUser(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "ID rule tidak valid.")
		return
	}
	current, err := h.q.GetWAAlertRule(r.Context(), alertsdb.GetWAAlertRuleParams{ID: id, UserID: uid})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Rule alert tidak ditemukan.")
			return
		}
		h.log.Warn("wa_rule_get_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Gagal memuat rule alert.")
		return
	}

	var in ruleInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "Body JSON tidak valid.")
		return
	}

	params := alertsdb.UpdateWAAlertRuleParams{
		ID:            id,
		UserID:        uid,
		PhoneE164:     current.PhoneE164,
		TargetType:    current.TargetType,
		TargetID:      current.TargetID,
		ConditionType: current.ConditionType,
		QuietStart:    current.QuietStart,
		QuietEnd:      current.QuietEnd,
		IsEnabled:     current.IsEnabled,
	}
	if in.PhoneE164 != nil {
		phone, err := normalizePhone(*in.PhoneE164)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_input", err.Error())
			return
		}
		params.PhoneE164 = phone
	}
	if in.TargetType != nil {
		if !validTargetType(*in.TargetType) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "target_type tidak dikenal.")
			return
		}
		params.TargetType = *in.TargetType
	}
	if in.TargetID != nil {
		params.TargetID = *in.TargetID
	}
	if in.ConditionType != nil {
		if !validConditionType(*in.ConditionType) {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "condition_type tidak dikenal.")
			return
		}
		params.ConditionType = *in.ConditionType
	}
	if in.QuietStart != nil {
		quiet, err := parseClock(*in.QuietStart)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "quiet_start harus HH:MM.")
			return
		}
		params.QuietStart = quiet
	}
	if in.QuietEnd != nil {
		quiet, err := parseClock(*in.QuietEnd)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "quiet_end harus HH:MM.")
			return
		}
		params.QuietEnd = quiet
	}
	if in.IsEnabled != nil {
		params.IsEnabled = *in.IsEnabled
	}

	rule, err := h.q.UpdateWAAlertRule(r.Context(), params)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Rule alert tidak ditemukan.")
			return
		}
		h.log.Warn("wa_rule_update_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Gagal memperbarui rule alert.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, toRuleResponse(rule))
}

func (h *handler) delete(w http.ResponseWriter, r *http.Request) {
	uid, ok := requestUser(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "ID rule tidak valid.")
		return
	}
	if _, err := h.q.DeleteWAAlertRule(r.Context(), alertsdb.DeleteWAAlertRuleParams{ID: id, UserID: uid}); err != nil {
		h.log.Warn("wa_rule_delete_failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Gagal menghapus rule alert.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) sendTest(w http.ResponseWriter, r *http.Request) {
	var in struct {
		PhoneE164 string `json:"phone_e164"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", "Body JSON tidak valid.")
		return
	}
	phone, err := normalizePhone(in.PhoneE164)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_input", err.Error())
		return
	}
	if err := h.waha.SendText(r.Context(), phone, "[Rondo] WhatsApp alerts are working."); err != nil {
		h.log.Warn("waha_test_send_failed", "err", err)
	}
	w.WriteHeader(http.StatusAccepted)
}

func requestUser(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	u, ok := auth.UserFrom(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return uuid.Nil, false
	}
	uid, err := u.UUID()
	if err != nil {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sesi tidak valid atau sudah berakhir.")
		return uuid.Nil, false
	}
	return uid, true
}

func validTargetType(v string) bool {
	switch v {
	case "BIG_MATCH", "FAV_TEAM", "PINNED_MATCH":
		return true
	}
	return false
}

func validConditionType(v string) bool {
	switch v {
	case "GOAL_OR_RED", "DRAW_MIN_75", "KICKOFF_15M":
		return true
	}
	return false
}

func valueOr(v *string, fallback string) string {
	if v == nil {
		return fallback
	}
	return *v
}
