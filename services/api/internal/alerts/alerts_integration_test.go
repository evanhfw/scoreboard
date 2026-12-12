//go:build integration

package alerts

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/pitchpulse/api/internal/platform/db/alertsdb"
	"github.com/pitchpulse/api/internal/platform/dbtest"
)

func TestIntegrationWAAlertRuleCRUD(t *testing.T) {
	pool := dbtest.Pool(t)
	ctx := context.Background()

	var userID uuid.UUID
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, name, role) VALUES ($1, $2, 'VIP') RETURNING id`,
		"it-"+uuid.NewString()+"@example.test", "VIP Alert User",
	).Scan(&userID); err != nil {
		t.Fatalf("create VIP user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID); err != nil {
			t.Errorf("cleanup user: %v", err)
		}
	})

	q := alertsdb.New(pool)
	created, err := q.CreateWAAlertRule(ctx, alertsdb.CreateWAAlertRuleParams{
		UserID:        userID,
		PhoneE164:     "6281234567890",
		TargetType:    "BIG_MATCH",
		TargetID:      "",
		ConditionType: "GOAL_OR_RED",
		QuietStart:    pgtype.Time{Microseconds: 22 * 3600 * 1e6, Valid: true},
		QuietEnd:      pgtype.Time{Microseconds: 6 * 3600 * 1e6, Valid: true},
		IsEnabled:     true,
	})
	if err != nil {
		t.Fatalf("create rule: %v", err)
	}
	assertAlertRule(t, created, userID, "GOAL_OR_RED", true, 22*3600*1e6, 6*3600*1e6)

	got, err := q.GetWAAlertRule(ctx, alertsdb.GetWAAlertRuleParams{ID: created.ID, UserID: userID})
	if err != nil {
		t.Fatalf("get rule: %v", err)
	}
	assertAlertRule(t, got, userID, "GOAL_OR_RED", true, 22*3600*1e6, 6*3600*1e6)

	updated, err := q.UpdateWAAlertRule(ctx, alertsdb.UpdateWAAlertRuleParams{
		ID:            created.ID,
		UserID:        userID,
		PhoneE164:     "6289990001111",
		TargetType:    "FAV_TEAM",
		TargetID:      "it-team",
		ConditionType: "KICKOFF_15M",
		QuietStart:    pgtype.Time{Microseconds: 23*3600*1e6 + 30*60*1e6, Valid: true},
		QuietEnd:      pgtype.Time{Microseconds: 5*3600*1e6 + 15*60*1e6, Valid: true},
		IsEnabled:     false,
	})
	if err != nil {
		t.Fatalf("update rule: %v", err)
	}
	if updated.PhoneE164 != "6289990001111" || updated.TargetType != "FAV_TEAM" || updated.TargetID != "it-team" {
		t.Fatalf("update not applied: %+v", updated)
	}
	assertAlertRule(t, updated, userID, "KICKOFF_15M", false, 23*3600*1e6+30*60*1e6, 5*3600*1e6+15*60*1e6)

	removed, err := q.DeleteWAAlertRule(ctx, alertsdb.DeleteWAAlertRuleParams{ID: created.ID, UserID: userID})
	if err != nil {
		t.Fatalf("delete rule: %v", err)
	}
	if removed != 1 {
		t.Fatalf("deleted rows = %d, want 1", removed)
	}
	if _, err := q.GetWAAlertRule(ctx, alertsdb.GetWAAlertRuleParams{ID: created.ID, UserID: userID}); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("rule still present after delete, err = %v", err)
	}
}

func assertAlertRule(t *testing.T, rule alertsdb.WaAlertRule, userID uuid.UUID, condition string, enabled bool, quietStart, quietEnd int64) {
	t.Helper()
	if rule.UserID != userID {
		t.Fatalf("user id = %s, want %s", rule.UserID, userID)
	}
	if rule.ConditionType != condition || rule.IsEnabled != enabled {
		t.Fatalf("condition/enabled = %q/%v, want %q/%v", rule.ConditionType, rule.IsEnabled, condition, enabled)
	}
	if !rule.QuietStart.Valid || rule.QuietStart.Microseconds != quietStart {
		t.Fatalf("quiet_start = %+v, want %d", rule.QuietStart, quietStart)
	}
	if !rule.QuietEnd.Valid || rule.QuietEnd.Microseconds != quietEnd {
		t.Fatalf("quiet_end = %+v, want %d", rule.QuietEnd, quietEnd)
	}
}
