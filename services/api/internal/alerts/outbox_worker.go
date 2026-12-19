package alerts

import (
	"context"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

const (
	outboxTick         = 5 * time.Second
	defaultBaseBackoff = 5 * time.Second
	defaultMaxBackoff  = 2 * time.Minute
	defaultMaxAttempts = 5
)

// OutboxStore persists WhatsApp delivery jobs for recoverable retries across restarts.
type OutboxStore interface {
	EnqueueWAAlertOutbox(ctx context.Context, arg alertsdb.EnqueueWAAlertOutboxParams) (int64, error)
	ClaimWAAlert(ctx context.Context, now time.Time) (alertsdb.WAAlertOutboxJob, error)
	MarkWAAlertDelivered(ctx context.Context, job alertsdb.WAAlertOutboxJob, deliveredAt time.Time) error
	MarkWAAlertRetry(ctx context.Context, job alertsdb.WAAlertOutboxJob, nextAttemptAt time.Time, lastErr string, updatedAt time.Time) error
	MarkWAAlertFailed(ctx context.Context, job alertsdb.WAAlertOutboxJob, lastErr string, updatedAt time.Time) error
	MarkWAAlertExpired(ctx context.Context, job alertsdb.WAAlertOutboxJob, updatedAt time.Time) error
	MarkWAAlertAmbiguous(ctx context.Context, job alertsdb.WAAlertOutboxJob, lastErr string, updatedAt time.Time) error
	OldestPendingWAAlertAgeSeconds(ctx context.Context, now time.Time) (float64, error)
}

// EnqueueForMatchTx writes matching WA alert outbox rows inside the caller's Postgres transaction
// so committed match updates and alert delivery jobs commit atomically.
func (e *Engine) EnqueueForMatchTx(ctx context.Context, tx pgx.Tx, events []eventbus.MatchEventOccurred, states []eventbus.MatchStateUpdated) error {
	if e.q == nil || tx == nil {
		return nil
	}
	txQ := e.q.WithTx(tx)
	now := e.now()
	rules, err := txQ.ListEnabledWAAlertRules(ctx)
	if err != nil {
		return err
	}
	for _, ev := range events {
		if !isGoalOrRed(ev.EventType) {
			continue
		}
		for _, rule := range rules {
			if rule.ConditionType != "GOAL_OR_RED" || inQuietHours(now, rule.QuietStart, rule.QuietEnd) {
				continue
			}
			if !e.ruleTargetsWithQueries(ctx, txQ, rule, ev.HomeTeamID, ev.AwayTeamID, ev.MatchID, ev.IsBigMatch) {
				continue
			}
			if _, err := txQ.EnqueueWAAlertOutbox(ctx, alertsdb.EnqueueWAAlertOutboxParams{
				DedupKey:      DedupKey(rule.ID, ev.MatchID, eventKey(ev)),
				RuleID:        rule.ID,
				MatchID:       ev.MatchID,
				EventKey:      eventKey(ev),
				PhoneE164:     rule.PhoneE164,
				Body:          goalText(ev),
				MaxAttempts:   e.maxAttempts,
				NextAttemptAt: now.UTC(),
			}); err != nil {
				return err
			}
		}
	}
	for _, st := range states {
		if !isLateDraw(st.Status, st.HomeScore, st.AwayScore, st.Minute) {
			continue
		}
		for _, rule := range rules {
			if rule.ConditionType != "DRAW_MIN_75" || inQuietHours(now, rule.QuietStart, rule.QuietEnd) {
				continue
			}
			if !e.ruleTargetsWithQueries(ctx, txQ, rule, st.HomeTeamID, st.AwayTeamID, st.MatchID, st.IsBigMatch) {
				continue
			}
			if _, err := txQ.EnqueueWAAlertOutbox(ctx, alertsdb.EnqueueWAAlertOutboxParams{
				DedupKey:      DedupKey(rule.ID, st.MatchID, "draw75"),
				RuleID:        rule.ID,
				MatchID:       st.MatchID,
				EventKey:      "draw75",
				PhoneE164:     rule.PhoneE164,
				Body:          drawText(st),
				MaxAttempts:   e.maxAttempts,
				NextAttemptAt: now.UTC(),
			}); err != nil {
				return err
			}
		}
	}
	return nil
}

func (e *Engine) enqueueOrNotify(ctx context.Context, rule alertsdb.WaAlertRule, matchID, evKey, text string, expiresAt *time.Time) {
	if e.outbox != nil {
		_, err := e.outbox.EnqueueWAAlertOutbox(ctx, alertsdb.EnqueueWAAlertOutboxParams{
			DedupKey:      DedupKey(rule.ID, matchID, evKey),
			RuleID:        rule.ID,
			MatchID:       matchID,
			EventKey:      evKey,
			PhoneE164:     rule.PhoneE164,
			Body:          text,
			MaxAttempts:   e.maxAttempts,
			NextAttemptAt: e.now().UTC(),
			ExpiresAt:     expiresAt,
		})
		if err != nil {
			e.log.Warn("wa_outbox_enqueue_failed", "rule_id", rule.ID, "match_id", matchID, "err", err)
		}
		return
	}
	e.notify(ctx, rule, matchID, evKey, text)
}

// ProcessOutboxOnce claims due outbox jobs, sends them through WAHA, and updates their status.
func (e *Engine) ProcessOutboxOnce(ctx context.Context) int {
	if e.outbox == nil || e.waha == nil {
		return 0
	}
	processed := 0
	for processed < 50 && ctx.Err() == nil {
		job, err := e.outbox.ClaimWAAlert(ctx, e.now().UTC())
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			e.log.Warn("wa_outbox_claim_failed", "err", err)
			break
		}
		now := e.now().UTC()
		processed++
		if job.ExpiresAt != nil && !now.Before(*job.ExpiresAt) {
			if err := e.outbox.MarkWAAlertExpired(ctx, job, now); err != nil {
				e.log.Warn("wa_outbox_expire_failed", "job_id", job.ID, "err", err)
			}
			continue
		}
		sendCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		err = e.waha.SendTextWithIdempotency(sendCtx, job.PhoneE164, job.Body, job.DedupKey)
		cancel()
		now = e.now().UTC()
		if err == nil {
			if markErr := e.outbox.MarkWAAlertDelivered(ctx, job, now); markErr != nil {
				e.log.Warn("wa_outbox_delivered_mark_failed", "job_id", job.ID, "err", markErr)
			}
			continue
		}

		var delivErr *DeliveryError
		if errors.As(err, &delivErr) && delivErr.Ambiguous {
			if markErr := e.outbox.MarkWAAlertAmbiguous(ctx, job, err.Error(), now); markErr != nil {
				e.log.Warn("wa_outbox_ambiguous_mark_failed", "job_id", job.ID, "err", markErr)
			}
			e.log.Warn("waha_send_ambiguous", "job_id", job.ID, "match_id", job.MatchID, "err", err)
			continue
		}

		nextAttempts := job.Attempts + 1
		maxAttempts := job.MaxAttempts
		if maxAttempts <= 0 {
			maxAttempts = e.maxAttempts
		}
		if errors.As(err, &delivErr) && delivErr.Transient && nextAttempts < maxAttempts {
			delay := e.backoffFor(int(nextAttempts))
			nextAt := now.Add(delay)
			if job.ExpiresAt != nil && !nextAt.Before(*job.ExpiresAt) {
				if markErr := e.outbox.MarkWAAlertExpired(ctx, job, now); markErr != nil {
					e.log.Warn("wa_outbox_expire_failed", "job_id", job.ID, "err", markErr)
				}
				continue
			}
			if markErr := e.outbox.MarkWAAlertRetry(ctx, job, nextAt, err.Error(), now); markErr != nil {
				e.log.Warn("wa_outbox_retry_mark_failed", "job_id", job.ID, "err", markErr)
			}
			continue
		}

		if markErr := e.outbox.MarkWAAlertFailed(ctx, job, err.Error(), now); markErr != nil {
			e.log.Warn("wa_outbox_failed_mark_failed", "job_id", job.ID, "err", markErr)
		}
	}

	if e.metrics != nil {
		if age, err := e.outbox.OldestPendingWAAlertAgeSeconds(ctx, e.now().UTC()); err == nil {
			e.metrics.SetOldestPendingAlertAge(age)
		}
	}
	return processed
}

func (e *Engine) backoffFor(attempt int) time.Duration {
	if attempt < 1 {
		attempt = 1
	}
	delay := e.baseBackoff
	for i := 1; i < attempt; i++ {
		delay *= 2
		if delay >= e.maxBackoff {
			delay = e.maxBackoff
			break
		}
	}
	if delay > e.maxBackoff {
		delay = e.maxBackoff
	}
	if e.jitter != nil {
		delay += e.jitter(delay / 4)
	}
	return delay
}

func defaultJitter(max time.Duration) time.Duration {
	if max <= 0 {
		return 0
	}
	return time.Duration(rand.Int64N(int64(max)))
}

func (e *Engine) ruleTargetsWithQueries(ctx context.Context, q *alertsdb.Queries, rule alertsdb.WaAlertRule, homeID, awayID, matchID string, isBig bool) bool {
	var favHome, favAway, pinned bool
	if rule.TargetType == "FAV_TEAM" && rule.TargetID == "" {
		favHome = e.userFavoriteWithQueries(ctx, q, rule.UserID, homeID)
		favAway = e.userFavoriteWithQueries(ctx, q, rule.UserID, awayID)
	}
	if rule.TargetType == "PINNED_MATCH" && rule.TargetID == "" {
		if found, err := q.UserPinnedMatchExists(ctx, alertsdb.UserPinnedMatchExistsParams{UserID: rule.UserID, MatchID: matchID}); err != nil {
			e.log.Warn("wa_pinned_query_failed", "err", err)
		} else {
			pinned = found
		}
	}
	return targetMatches(rule, homeID, awayID, matchID, isBig, favHome, favAway, pinned)
}

func (e *Engine) userFavoriteWithQueries(ctx context.Context, q *alertsdb.Queries, userID uuid.UUID, teamID string) bool {
	if teamID == "" {
		return false
	}
	found, err := q.UserFavoriteTeamExists(ctx, alertsdb.UserFavoriteTeamExistsParams{
		UserID: userID,
		TeamID: teamID,
	})
	if err != nil {
		e.log.Warn("wa_favorite_query_failed", "err", err)
		return false
	}
	return found
}
