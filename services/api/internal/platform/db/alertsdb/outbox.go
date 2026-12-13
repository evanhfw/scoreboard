package alertsdb

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type WAAlertOutboxJob struct {
	ID            uuid.UUID  `json:"id"`
	DedupKey      string     `json:"dedup_key"`
	RuleID        uuid.UUID  `json:"rule_id"`
	MatchID       string     `json:"match_id"`
	EventKey      string     `json:"event_key"`
	PhoneE164     string     `json:"phone_e164"`
	Body          string     `json:"body"`
	Status        string     `json:"status"`
	Attempts      int32      `json:"attempts"`
	MaxAttempts   int32      `json:"max_attempts"`
	NextAttemptAt time.Time  `json:"next_attempt_at"`
	ExpiresAt     *time.Time `json:"expires_at"`
	LastError     string     `json:"last_error"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
	DeliveredAt   *time.Time `json:"delivered_at"`
}

type EnqueueWAAlertOutboxParams struct {
	DedupKey      string
	RuleID        uuid.UUID
	MatchID       string
	EventKey      string
	PhoneE164     string
	Body          string
	MaxAttempts   int32
	NextAttemptAt time.Time
	ExpiresAt     *time.Time
}

const enqueueWAAlertOutbox = `-- name: EnqueueWAAlertOutbox :execrows
INSERT INTO wa_alert_outbox (
    dedup_key, rule_id, match_id, event_key, phone_e164, body, max_attempts, next_attempt_at, expires_at
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (dedup_key) DO NOTHING
`

func (q *Queries) EnqueueWAAlertOutbox(ctx context.Context, arg EnqueueWAAlertOutboxParams) (int64, error) {
	maxAttempts := arg.MaxAttempts
	if maxAttempts <= 0 {
		maxAttempts = 5
	}
	nextAttempt := arg.NextAttemptAt
	if nextAttempt.IsZero() {
		nextAttempt = time.Now().UTC()
	}
	tag, err := q.db.Exec(ctx, enqueueWAAlertOutbox,
		arg.DedupKey,
		arg.RuleID,
		arg.MatchID,
		arg.EventKey,
		arg.PhoneE164,
		arg.Body,
		maxAttempts,
		nextAttempt,
		arg.ExpiresAt,
	)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// ClaimWAAlert leases one job immediately before sending. The returned
// next_attempt_at fences late completions if a crashed worker's lease is reclaimed.
func (q *Queries) ClaimWAAlert(ctx context.Context, now time.Time) (WAAlertOutboxJob, error) {
	var j WAAlertOutboxJob
	err := q.db.QueryRow(ctx, `
UPDATE wa_alert_outbox
SET next_attempt_at = clock_timestamp() + interval '1 minute'
WHERE id = (
    SELECT id FROM wa_alert_outbox
    WHERE status = 'PENDING' AND next_attempt_at <= LEAST($1::timestamptz, now())
    ORDER BY next_attempt_at, created_at, id
    LIMIT 1 FOR UPDATE SKIP LOCKED
)
RETURNING id, dedup_key, rule_id, match_id, event_key, phone_e164, body,
          status, attempts, max_attempts, next_attempt_at, expires_at, last_error,
          created_at, updated_at, delivered_at
`, now).Scan(&j.ID, &j.DedupKey, &j.RuleID, &j.MatchID, &j.EventKey, &j.PhoneE164, &j.Body,
		&j.Status, &j.Attempts, &j.MaxAttempts, &j.NextAttemptAt, &j.ExpiresAt, &j.LastError,
		&j.CreatedAt, &j.UpdatedAt, &j.DeliveredAt)
	return j, err
}

func (q *Queries) MarkWAAlertDelivered(ctx context.Context, job WAAlertOutboxJob, deliveredAt time.Time) error {
	tag, err := q.db.Exec(ctx, `
UPDATE wa_alert_outbox
SET status = 'DELIVERED', attempts = attempts + 1, last_error = '', delivered_at = $2, updated_at = $2
WHERE id = $1 AND status = 'PENDING' AND next_attempt_at = $3
`, job.ID, deliveredAt, job.NextAttemptAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (q *Queries) MarkWAAlertRetry(ctx context.Context, job WAAlertOutboxJob, nextAttemptAt time.Time, lastErr string, updatedAt time.Time) error {
	tag, err := q.db.Exec(ctx, `
UPDATE wa_alert_outbox
SET status = 'PENDING', attempts = attempts + 1, next_attempt_at = $2, last_error = $3, updated_at = $4
WHERE id = $1 AND status = 'PENDING' AND next_attempt_at = $5
`, job.ID, nextAttemptAt, lastErr, updatedAt, job.NextAttemptAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (q *Queries) MarkWAAlertFailed(ctx context.Context, job WAAlertOutboxJob, lastErr string, updatedAt time.Time) error {
	tag, err := q.db.Exec(ctx, `
UPDATE wa_alert_outbox
SET status = 'FAILED', attempts = attempts + 1, last_error = $2, updated_at = $3
WHERE id = $1 AND status = 'PENDING' AND next_attempt_at = $4
`, job.ID, lastErr, updatedAt, job.NextAttemptAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (q *Queries) MarkWAAlertExpired(ctx context.Context, job WAAlertOutboxJob, updatedAt time.Time) error {
	tag, err := q.db.Exec(ctx, `
UPDATE wa_alert_outbox
SET status = 'EXPIRED', last_error = 'expired', updated_at = $2
WHERE id = $1 AND status = 'PENDING' AND next_attempt_at = $3
`, job.ID, updatedAt, job.NextAttemptAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (q *Queries) MarkWAAlertAmbiguous(ctx context.Context, job WAAlertOutboxJob, lastErr string, updatedAt time.Time) error {
	tag, err := q.db.Exec(ctx, `
UPDATE wa_alert_outbox
SET status = 'AMBIGUOUS', attempts = attempts + 1, last_error = $2, updated_at = $3
WHERE id = $1 AND status = 'PENDING' AND next_attempt_at = $4
`, job.ID, lastErr, updatedAt, job.NextAttemptAt)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (q *Queries) OldestPendingWAAlertAgeSeconds(ctx context.Context, now time.Time) (float64, error) {
	var age float64
	err := q.db.QueryRow(ctx, `
SELECT COALESCE(EXTRACT(EPOCH FROM ($1::timestamptz - MIN(created_at))), 0)
FROM wa_alert_outbox
WHERE status = 'PENDING'
`, now).Scan(&age)
	if err == pgx.ErrNoRows {
		return 0, nil
	}
	if age < 0 {
		age = 0
	}
	return age, err
}
