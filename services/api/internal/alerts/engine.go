package alerts

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

const (
	// kickoffWindow is how far ahead the ticker looks for upcoming matches.
	kickoffWindow = 15 * time.Minute
	// kickoffTick is the resolution of the kickoff check.
	kickoffTick = time.Minute
)

// Engine consumes match events and delivers matching VIP WA alerts.
type Engine struct {
	q       *alertsdb.Queries
	outbox  OutboxStore
	bus     *eventbus.Bus
	waha    *WAHAClient
	dedup   Deduper
	metrics *eventbus.OpsStats
	log     *slog.Logger

	now         func() time.Time
	tick        time.Duration
	outboxEvery time.Duration
	window      time.Duration
	baseBackoff time.Duration
	maxBackoff  time.Duration
	maxAttempts int32
	jitter      func(max time.Duration) time.Duration
}

// NewEngine builds an engine. q or dedup may be nil; sends are then skipped.
func NewEngine(q *alertsdb.Queries, bus *eventbus.Bus, waha *WAHAClient, dedup Deduper, log *slog.Logger) *Engine {
	if log == nil {
		log = slog.Default()
	}
	var outbox OutboxStore
	if q != nil {
		outbox = q
	}
	return &Engine{
		q:           q,
		outbox:      outbox,
		bus:         bus,
		waha:        waha,
		dedup:       dedup,
		log:         log,
		now:         time.Now,
		tick:        kickoffTick,
		outboxEvery: outboxTick,
		window:      kickoffWindow,
		baseBackoff: defaultBaseBackoff,
		maxBackoff:  defaultMaxBackoff,
		maxAttempts: defaultMaxAttempts,
		jitter:      defaultJitter,
	}
}

// SetOutbox overrides the outbox persistence store (nil falls back to direct notify).
func (e *Engine) SetOutbox(outbox OutboxStore) {
	e.outbox = outbox
}

// SetMetrics attaches operational metrics for pending alert age reporting.
func (e *Engine) SetMetrics(m *eventbus.OpsStats) {
	e.metrics = m
}

// Run consumes eventbus publications, polls upcoming kickoffs, and drains the outbox until ctx ends.
func (e *Engine) Run(ctx context.Context) {
	if e.bus == nil {
		<-ctx.Done()
		return
	}
	events, unsubEvents := e.bus.SubscribeEvents()
	defer unsubEvents()
	states, unsubStates := e.bus.SubscribeStates()
	defer unsubStates()

	ticker := time.NewTicker(e.tick)
	defer ticker.Stop()

	outboxTicker := time.NewTicker(e.outboxEvery)
	defer outboxTicker.Stop()

	e.checkKickoffs(ctx)
	e.ProcessOutboxOnce(ctx)
	for {
		select {
		case <-ctx.Done():
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			e.handleEvent(ctx, ev)
		case st, ok := <-states:
			if !ok {
				return
			}
			e.handleState(ctx, st)
		case <-ticker.C:
			e.checkKickoffs(ctx)
		case <-outboxTicker.C:
			e.ProcessOutboxOnce(ctx)
		}
	}
}

func (e *Engine) handleEvent(ctx context.Context, ev eventbus.MatchEventOccurred) {
	if e.q == nil || !isGoalOrRed(ev.EventType) {
		return
	}
	rules, err := e.q.ListEnabledWAAlertRules(ctx)
	if err != nil {
		e.log.Warn("wa_rules_query_failed", "err", err)
		return
	}
	for _, rule := range rules {
		if rule.ConditionType != "GOAL_OR_RED" {
			continue
		}
		if !e.ruleTargets(ctx, rule, ev.HomeTeamID, ev.AwayTeamID, ev.MatchID, ev.IsBigMatch) {
			continue
		}
		if inQuietHours(e.now(), rule.QuietStart, rule.QuietEnd) {
			continue
		}
		e.enqueueOrNotify(ctx, rule, ev.MatchID, eventKey(ev), goalText(ev), nil)
	}
	e.ProcessOutboxOnce(ctx)
}

func (e *Engine) handleState(ctx context.Context, st eventbus.MatchStateUpdated) {
	if e.q == nil || !isLateDraw(st.Status, st.HomeScore, st.AwayScore, st.Minute) {
		return
	}
	rules, err := e.q.ListEnabledWAAlertRules(ctx)
	if err != nil {
		e.log.Warn("wa_rules_query_failed", "err", err)
		return
	}
	for _, rule := range rules {
		if rule.ConditionType != "DRAW_MIN_75" {
			continue
		}
		if !e.ruleTargets(ctx, rule, st.HomeTeamID, st.AwayTeamID, st.MatchID, st.IsBigMatch) {
			continue
		}
		if inQuietHours(e.now(), rule.QuietStart, rule.QuietEnd) {
			continue
		}
		e.enqueueOrNotify(ctx, rule, st.MatchID, "draw75", drawText(st), nil)
	}
	e.ProcessOutboxOnce(ctx)
}

func (e *Engine) checkKickoffs(ctx context.Context) {
	if e.q == nil {
		return
	}
	now := e.now()
	matches, err := e.q.ListUpcomingKickoffs(ctx, alertsdb.ListUpcomingKickoffsParams{
		KickoffAt:   now,
		KickoffAt_2: now.Add(e.window),
	})
	if err != nil {
		e.log.Warn("wa_kickoff_query_failed", "err", err)
		return
	}
	if len(matches) == 0 {
		return
	}
	rules, err := e.q.ListEnabledWAAlertRules(ctx)
	if err != nil {
		e.log.Warn("wa_rules_query_failed", "err", err)
		return
	}
	for _, rule := range rules {
		if rule.ConditionType != "KICKOFF_15M" {
			continue
		}
		if inQuietHours(now, rule.QuietStart, rule.QuietEnd) {
			continue
		}
		for _, m := range matches {
			if !e.ruleTargets(ctx, rule, m.HomeTeamID, m.AwayTeamID, m.ID, m.IsBigMatch) {
				continue
			}
			expiresAt := m.KickoffAt
			e.enqueueOrNotify(ctx, rule, m.ID, "kickoff15", kickoffText(m), &expiresAt)
		}
	}
	e.ProcessOutboxOnce(ctx)
}

// ruleTargets resolves the rule's target type against one match.
func (e *Engine) ruleTargets(ctx context.Context, rule alertsdb.WaAlertRule, homeID, awayID, matchID string, isBig bool) bool {
	var favHome, favAway, pinned bool
	if rule.TargetType == "FAV_TEAM" && rule.TargetID == "" {
		favHome = e.userFavorite(ctx, rule.UserID, homeID)
		favAway = e.userFavorite(ctx, rule.UserID, awayID)
	}
	if rule.TargetType == "PINNED_MATCH" && rule.TargetID == "" {
		if found, err := e.q.UserPinnedMatchExists(ctx, alertsdb.UserPinnedMatchExistsParams{UserID: rule.UserID, MatchID: matchID}); err != nil {
			e.log.Warn("wa_pinned_query_failed", "err", err)
		} else {
			pinned = found
		}
	}
	return targetMatches(rule, homeID, awayID, matchID, isBig, favHome, favAway, pinned)
}

func (e *Engine) userFavorite(ctx context.Context, userID uuid.UUID, teamID string) bool {
	if teamID == "" {
		return false
	}
	found, err := e.q.UserFavoriteTeamExists(ctx, alertsdb.UserFavoriteTeamExistsParams{
		UserID: userID,
		TeamID: teamID,
	})
	if err != nil {
		e.log.Warn("wa_favorite_query_failed", "err", err)
		return false
	}
	return found
}

func (e *Engine) notify(ctx context.Context, rule alertsdb.WaAlertRule, matchID, evKey, text string) {
	if e.waha == nil {
		return
	}
	key := DedupKey(rule.ID, matchID, evKey)
	if e.dedup != nil {
		claimed, err := e.dedup.Claim(ctx, key, dedupTTL)
		if err != nil {
			e.log.Warn("wa_dedup_failed", "rule_id", rule.ID, "err", err)
			return
		}
		if !claimed {
			return
		}
	}
	if err := e.waha.SendTextWithIdempotency(ctx, rule.PhoneE164, text, key); err != nil {
		e.log.Warn("waha_send_failed", "rule_id", rule.ID, "match_id", matchID, "err", err)
	}
}

func targetMatches(rule alertsdb.WaAlertRule, homeID, awayID, matchID string, isBig, favHome, favAway, pinned bool) bool {
	switch rule.TargetType {
	case "BIG_MATCH":
		return isBig
	case "FAV_TEAM":
		if rule.TargetID != "" {
			return rule.TargetID == homeID || rule.TargetID == awayID
		}
		return favHome || favAway
	case "PINNED_MATCH":
		if rule.TargetID != "" {
			return rule.TargetID == matchID
		}
		return pinned
	}
	return false
}

func isGoalOrRed(eventType string) bool {
	switch strings.ToLower(eventType) {
	case "goal", "red":
		return true
	}
	return false
}

func isLateDraw(status string, homeScore, awayScore int, minute string) bool {
	return status == "LIVE" && homeScore == awayScore && minuteValue(minute) >= 75
}

// minuteValue parses "75'", "90+2" and similar into an integer minute.
func minuteValue(minute string) int {
	raw := strings.TrimSuffix(strings.TrimSpace(minute), "'")
	base, extra, _ := strings.Cut(raw, "+")
	n, err := strconv.Atoi(strings.TrimSpace(base))
	if err != nil {
		return 0
	}
	if extra != "" {
		if add, err := strconv.Atoi(strings.TrimSpace(extra)); err == nil {
			n += add
		}
	}
	return n
}

func eventKey(ev eventbus.MatchEventOccurred) string {
	if ev.EventID != "" {
		return ev.EventID
	}
	return fmt.Sprintf("%s-%d-%d", strings.ToLower(ev.EventType), ev.HomeScore, ev.AwayScore)
}

func goalText(ev eventbus.MatchEventOccurred) string {
	label := "GOAL"
	if strings.EqualFold(ev.EventType, "red") {
		label = "RED CARD"
	}
	text := fmt.Sprintf("[Rondo] %s! %s %d-%d %s", label, ev.HomeTeam, ev.HomeScore, ev.AwayScore, ev.AwayTeam)
	if ev.Minute != "" {
		text += " (" + ev.Minute + ")"
	}
	if ev.PlayerName != "" {
		text += " - " + ev.PlayerName
	}
	return text
}

func drawText(st eventbus.MatchStateUpdated) string {
	return fmt.Sprintf("[Rondo] Still level · %s %d-%d %s (%s).",
		st.HomeTeam, st.HomeScore, st.AwayScore, st.AwayTeam, st.Minute)
}

func kickoffText(m alertsdb.ListUpcomingKickoffsRow) string {
	return fmt.Sprintf("[Rondo] %s vs %s kicks off in 15 minutes.",
		m.HomeTeam, m.AwayTeam)
}
