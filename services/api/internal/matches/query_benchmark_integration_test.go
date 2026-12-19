//go:build integration

package matches

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
)

func explainPlan(t *testing.T, ctx context.Context, pool *pgxpool.Pool, sql string, args ...any) string {
	t.Helper()
	rows, err := pool.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS) "+sql, args...)
	if err != nil {
		t.Fatalf("EXPLAIN failed: %v", err)
	}
	defer rows.Close()
	var lines []string
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatalf("scan plan: %v", err)
		}
		lines = append(lines, line)
	}
	return strings.Join(lines, "\n")
}

func TestMeasureFixtureQueryCostsAndParity(t *testing.T) {
	pool := openTestPool(t)
	ctx := context.Background()
	prefix := "bench-" + time.Now().Format("150405")
	leagueID := prefix + "-lg"

	t.Cleanup(func() {
		cleanCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM match_events WHERE match_id LIKE $1`, prefix+"%")
		_, _ = pool.Exec(cleanCtx, `DELETE FROM matches WHERE id LIKE $1`, prefix+"%")
		_, _ = pool.Exec(cleanCtx, `DELETE FROM teams WHERE id LIKE $1`, prefix+"%")
		_, _ = pool.Exec(cleanCtx, `DELETE FROM leagues WHERE id = $1`, leagueID)
	})

	q := matchesdb.New(pool)
	if err := q.UpsertLeague(ctx, matchesdb.UpsertLeagueParams{
		ID: leagueID, Name: "Benchmark League", Country: "Test",
	}); err != nil {
		t.Fatalf("UpsertLeague: %v", err)
	}

	// Seed 20 teams.
	teamIDs := make([]string, 20)
	for i := 0; i < 20; i++ {
		tid := fmt.Sprintf("%s-t%02d", prefix, i)
		teamIDs[i] = tid
		if err := q.UpsertTeam(ctx, matchesdb.UpsertTeamParams{
			ID: tid, LeagueID: leagueID, Name: fmt.Sprintf("Team %02d", i), ShortName: fmt.Sprintf("T%02d", i),
		}); err != nil {
			t.Fatalf("UpsertTeam %s: %v", tid, err)
		}
	}

	// Seed representative data:
	// - 120 busy matchday fixtures (including tied kickoff times and zero-card fixtures)
	// - 15 live fixtures across 2 days
	// - 20 historical H2H meetings between t00 & t01 (both home/away orientations)
	baseDay := time.Date(2026, 6, 10, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 120; i++ {
		mid := fmt.Sprintf("%s-day-%03d", prefix, i)
		home := teamIDs[i%20]
		away := teamIDs[(i+1)%20]
		// Deliberately tie kickoff times in pairs to test deterministic ordering.
		ko := baseDay.Add(time.Duration(i/2) * 5 * time.Minute)
		status := "FINISHED"
		if i < 15 {
			status = "LIVE"
		}
		if _, err := q.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
			ID: mid, LeagueID: leagueID, HomeTeamID: home, AwayTeamID: away,
			KickoffAt: ko, Status: status, Minute: "45'", HomeScore: int32(i % 4), AwayScore: int32((i + 1) % 3),
		}); err != nil {
			t.Fatalf("UpsertMatch %s: %v", mid, err)
		}
		// Add events to half the fixtures (leaving half with zero cards/events for parity check).
		if i%2 == 0 {
			for e := 0; e < 4; e++ {
				evType := "goal"
				if e == 3 {
					evType = "red"
				}
				side := "home"
				if (i+e)%2 == 1 {
					side = "away"
				}
				if err := q.UpsertMatchEvent(ctx, matchesdb.UpsertMatchEventParams{
					ID: fmt.Sprintf("%s-ev-%d", mid, e), MatchID: mid, Minute: fmt.Sprintf("%d'", 10+e*15),
					EventType: evType, Side: side, PlayerName: "Player", Detail: "",
				}); err != nil {
					t.Fatalf("UpsertMatchEvent: %v", err)
				}
			}
		}
	}

	for i := 0; i < 20; i++ {
		mid := fmt.Sprintf("%s-h2h-%02d", prefix, i)
		home, away := teamIDs[0], teamIDs[1]
		if i%2 == 1 {
			home, away = teamIDs[1], teamIDs[0]
		}
		ko := baseDay.AddDate(0, -(i + 1), 0)
		if _, err := q.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
			ID: mid, LeagueID: leagueID, HomeTeamID: home, AwayTeamID: away,
			KickoffAt: ko, Status: "FINISHED", Minute: "FT", HomeScore: int32(i % 3), AwayScore: int32((i + 1) % 2),
		}); err != nil {
			t.Fatalf("UpsertMatch H2H %s: %v", mid, err)
		}
	}

	_, _ = pool.Exec(ctx, "ANALYZE matches")
	_, _ = pool.Exec(ctx, "ANALYZE match_events")

	// 1. Compare current correlated red-card subqueries vs single filtered LEFT JOIN aggregate.
	subquerySQL := `
SELECT m.id,
  (SELECT COUNT(*) FROM match_events e WHERE e.match_id = m.id AND e.event_type = 'red' AND e.side = 'home') AS home_red_cards,
  (SELECT COUNT(*) FROM match_events e WHERE e.match_id = m.id AND e.event_type = 'red' AND e.side = 'away') AS away_red_cards
FROM matches m
WHERE m.kickoff_at >= $1 AND m.kickoff_at < $2 AND m.league_id = $3
ORDER BY m.kickoff_at ASC, m.id ASC`

	filteredAggSQL := `
SELECT m.id,
  COALESCE(rc.home_red_cards, 0) AS home_red_cards,
  COALESCE(rc.away_red_cards, 0) AS away_red_cards
FROM matches m
LEFT JOIN (
  SELECT match_id,
    COUNT(*) FILTER (WHERE side = 'home') AS home_red_cards,
    COUNT(*) FILTER (WHERE side = 'away') AS away_red_cards
  FROM match_events
  WHERE event_type = 'red'
  GROUP BY match_id
) rc ON rc.match_id = m.id
WHERE m.kickoff_at >= $1 AND m.kickoff_at < $2 AND m.league_id = $3
ORDER BY m.kickoff_at ASC, m.id ASC`

	type cardRow struct {
		id         string
		home, away int64
	}
	readRows := func(sql string) []cardRow {
		rows, err := pool.Query(ctx, sql, baseDay, baseDay.AddDate(0, 0, 1), leagueID)
		if err != nil {
			t.Fatalf("query parity: %v", err)
		}
		defer rows.Close()
		var out []cardRow
		for rows.Next() {
			var r cardRow
			if err := rows.Scan(&r.id, &r.home, &r.away); err != nil {
				t.Fatalf("scan parity: %v", err)
			}
			out = append(out, r)
		}
		return out
	}

	subRows := readRows(subquerySQL)
	aggRows := readRows(filteredAggSQL)
	if len(subRows) != 120 || len(aggRows) != len(subRows) {
		t.Fatalf("row count mismatch: sub=%d agg=%d want=120", len(subRows), len(aggRows))
	}
	for i := range subRows {
		if subRows[i] != aggRows[i] {
			t.Fatalf("parity mismatch at %d: sub=%+v agg=%+v", i, subRows[i], aggRows[i])
		}
	}

	// Verify PreviousMeetings parity for reversed home/away teams.
	h2hForward, err := q.PreviousMeetings(ctx, matchesdb.PreviousMeetingsParams{
		HomeTeamID: teamIDs[0], AwayTeamID: teamIDs[1], KickoffAt: baseDay,
	})
	if err != nil {
		t.Fatalf("PreviousMeetings forward: %v", err)
	}
	h2hReverse, err := q.PreviousMeetings(ctx, matchesdb.PreviousMeetingsParams{
		HomeTeamID: teamIDs[1], AwayTeamID: teamIDs[0], KickoffAt: baseDay,
	})
	if err != nil {
		t.Fatalf("PreviousMeetings reverse: %v", err)
	}
	if len(h2hForward) != 5 || len(h2hReverse) != 5 {
		t.Fatalf("PreviousMeetings len forward=%d reverse=%d, want 5", len(h2hForward), len(h2hReverse))
	}
	for i := range h2hForward {
		if h2hForward[i].ID != h2hReverse[i].ID {
			t.Fatalf("PreviousMeetings reversed team mismatch at %d: %s vs %s", i, h2hForward[i].ID, h2hReverse[i].ID)
		}
	}

	t.Logf("\n--- EXPLAIN: ListMatches (correlated red-card subqueries) ---\n%s",
		explainPlan(t, ctx, pool, subquerySQL, baseDay, baseDay.AddDate(0, 0, 1), leagueID))
	t.Logf("\n--- EXPLAIN: ListMatches (filtered aggregate LEFT JOIN) ---\n%s",
		explainPlan(t, ctx, pool, filteredAggSQL, baseDay, baseDay.AddDate(0, 0, 1), leagueID))
	t.Logf("\n--- EXPLAIN: ListLiveMatches ---\n%s",
		explainPlan(t, ctx, pool, `SELECT id, kickoff_at FROM matches WHERE status = 'LIVE' AND ($1::text = '' OR league_id = $1) ORDER BY kickoff_at ASC, id ASC`, leagueID))
	t.Logf("\n--- EXPLAIN: PreviousMeetings ---\n%s",
		explainPlan(t, ctx, pool, `SELECT id, kickoff_at FROM matches WHERE status = 'FINISHED' AND ((home_team_id = $1 AND away_team_id = $2) OR (home_team_id = $2 AND away_team_id = $1)) AND kickoff_at < $3 ORDER BY kickoff_at DESC LIMIT 5`, teamIDs[0], teamIDs[1], baseDay))
}
