package eventbus

import (
	"fmt"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type leaguePollStat struct {
	lastSuccessUnix  int64
	lastDurationSecs float64
	successCount     uint64
	failureCount     uint64
}

// OpsStats tracks low-cardinality operational metrics without user or match IDs.
type OpsStats struct {
	aiEnabled         atomic.Bool
	aiOK              atomic.Uint64
	aiFailed          atomic.Uint64
	aiSuccessAt       atomic.Int64
	aiFailureAt       atomic.Int64
	mu                sync.RWMutex
	polls             map[string]*leaguePollStat
	failedWrites      atomic.Uint64
	droppedSSE        atomic.Uint64
	oldestAlertAgeSec atomic.Uint64
}

// NewOpsStats returns an initialized operational stats registry.
func NewOpsStats() *OpsStats {
	return &OpsStats{
		polls: make(map[string]*leaguePollStat),
	}
}

func (r *OpsStats) SetAIEnabled(enabled bool) {
	if r != nil {
		r.aiEnabled.Store(enabled)
	}
}

// RecordAI tracks actual provider completions. Cached summaries never call it.
func (r *OpsStats) RecordAI(success bool) {
	if r == nil {
		return
	}
	if success {
		r.aiOK.Add(1)
		r.aiSuccessAt.Store(time.Now().Unix())
	} else {
		r.aiFailed.Add(1)
		r.aiFailureAt.Store(time.Now().Unix())
	}
}

// RecordPoll records the outcome and duration of a single league poll.
func (r *OpsStats) RecordPoll(leagueID string, dur time.Duration, ok bool, at time.Time) {
	if r == nil || leagueID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	st := r.polls[leagueID]
	if st == nil {
		st = &leaguePollStat{}
		r.polls[leagueID] = st
	}
	st.lastDurationSecs = dur.Seconds()
	if ok {
		st.successCount++
		st.lastSuccessUnix = at.UTC().Unix()
	} else {
		st.failureCount++
	}
}

// IncFailedWrite increments the counter for failed database writes.
func (r *OpsStats) IncFailedWrite() {
	if r == nil {
		return
	}
	r.failedWrites.Add(1)
}

// IncDroppedSSE increments the counter for dropped eventbus or SSE messages.
func (r *OpsStats) IncDroppedSSE() {
	if r == nil {
		return
	}
	r.droppedSSE.Add(1)
}

// SetOldestPendingAlertAge updates the age in seconds of the oldest pending WhatsApp alert.
func (r *OpsStats) SetOldestPendingAlertAge(seconds float64) {
	if r == nil {
		return
	}
	if seconds < 0 {
		seconds = 0
	}
	r.oldestAlertAgeSec.Store(uint64(seconds))
}

// Render formats all low-cardinality operational counters and gauges in Prometheus text format.
func (r *OpsStats) Render() string {
	var b strings.Builder
	b.WriteString("# HELP rondo_ingestion_last_success_timestamp_seconds Unix timestamp of last successful league poll.\n")
	b.WriteString("# TYPE rondo_ingestion_last_success_timestamp_seconds gauge\n")
	b.WriteString("# HELP rondo_ingestion_poll_duration_seconds Duration of the most recent league poll.\n")
	b.WriteString("# TYPE rondo_ingestion_poll_duration_seconds gauge\n")
	b.WriteString("# HELP rondo_ingestion_polls_total Total league polls by status.\n")
	b.WriteString("# TYPE rondo_ingestion_polls_total counter\n")

	r.mu.RLock()
	leagues := make([]string, 0, len(r.polls))
	for k := range r.polls {
		leagues = append(leagues, k)
	}
	sort.Strings(leagues)
	for _, league := range leagues {
		st := r.polls[league]
		fmt.Fprintf(&b, "rondo_ingestion_last_success_timestamp_seconds{league=%q} %d\n", league, st.lastSuccessUnix)
		fmt.Fprintf(&b, "rondo_ingestion_poll_duration_seconds{league=%q} %.6f\n", league, st.lastDurationSecs)
		fmt.Fprintf(&b, "rondo_ingestion_polls_total{league=%q,status=\"ok\"} %d\n", league, st.successCount)
		fmt.Fprintf(&b, "rondo_ingestion_polls_total{league=%q,status=\"error\"} %d\n", league, st.failureCount)
	}
	r.mu.RUnlock()

	b.WriteString("# HELP rondo_db_failed_writes_total Total failed database writes during ingestion.\n")
	b.WriteString("# TYPE rondo_db_failed_writes_total counter\n")
	fmt.Fprintf(&b, "rondo_db_failed_writes_total %d\n", r.failedWrites.Load())

	b.WriteString("# HELP rondo_sse_dropped_messages_total Total dropped eventbus or SSE subscriber messages.\n")
	b.WriteString("# TYPE rondo_sse_dropped_messages_total counter\n")
	fmt.Fprintf(&b, "rondo_sse_dropped_messages_total %d\n", r.droppedSSE.Load())

	b.WriteString("# HELP rondo_wa_alert_oldest_pending_age_seconds Age in seconds of the oldest pending WhatsApp alert.\n")
	b.WriteString("# TYPE rondo_wa_alert_oldest_pending_age_seconds gauge\n")
	fmt.Fprintf(&b, "rondo_wa_alert_oldest_pending_age_seconds %d\n", r.oldestAlertAgeSec.Load())

	enabled := 0
	if r.aiEnabled.Load() {
		enabled = 1
	}
	fmt.Fprintf(&b, "scoreboard_ai_enabled %d\n", enabled)
	fmt.Fprintf(&b, "scoreboard_ai_requests_total{result=\"success\"} %d\n", r.aiOK.Load())
	fmt.Fprintf(&b, "scoreboard_ai_requests_total{result=\"failure\"} %d\n", r.aiFailed.Load())
	fmt.Fprintf(&b, "scoreboard_ai_last_success_timestamp_seconds %d\n", r.aiSuccessAt.Load())
	fmt.Fprintf(&b, "scoreboard_ai_last_failure_timestamp_seconds %d\n", r.aiFailureAt.Load())
	return b.String()
}

// Handler serves operational metrics in text/plain Prometheus exposition format.
func (r *OpsStats) Handler() http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(r.Render()))
	}
}
