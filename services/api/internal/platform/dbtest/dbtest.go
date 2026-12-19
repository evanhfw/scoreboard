//go:build integration

// Package dbtest opens the Postgres database named by TEST_DATABASE_URL for
// integration tests. The schema is expected to exist already (db/schema.sql).
package dbtest

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
)

// Pool returns a pool for TEST_DATABASE_URL. The test skips when the variable
// is unset, and the pool is closed when the test finishes.
func Pool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := db.NewPool(context.Background(), url)
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// Fixture is one league with two teams and one match, all deleted at test cleanup.
type Fixture struct {
	LeagueID   string
	HomeTeamID string
	AwayTeamID string
	MatchID    string
}

// NewMatch inserts a league, two teams and an UPCOMING match kicking off at kickoff.
func NewMatch(t *testing.T, pool *pgxpool.Pool, kickoff time.Time) Fixture {
	t.Helper()
	ctx := context.Background()
	q := matchesdb.New(pool)
	suffix := uuid.NewString()
	f := Fixture{
		LeagueID:   "it-league-" + suffix,
		HomeTeamID: "it-home-" + suffix,
		AwayTeamID: "it-away-" + suffix,
		MatchID:    "it-match-" + suffix,
	}

	if err := q.UpsertLeague(ctx, matchesdb.UpsertLeagueParams{
		ID: f.LeagueID, Name: "Integration League", Country: "ID", BroadcastLabel: "Test TV",
	}); err != nil {
		t.Fatalf("insert league: %v", err)
	}
	for _, team := range []struct{ id, name string }{
		{f.HomeTeamID, "Home FC"},
		{f.AwayTeamID, "Away FC"},
	} {
		if err := q.UpsertTeam(ctx, matchesdb.UpsertTeamParams{
			ID: team.id, LeagueID: f.LeagueID, Name: team.name, ShortName: team.name,
		}); err != nil {
			t.Fatalf("insert team %s: %v", team.id, err)
		}
	}
	if err := q.UpsertMatch(ctx, matchesdb.UpsertMatchParams{
		ID:         f.MatchID,
		LeagueID:   f.LeagueID,
		HomeTeamID: f.HomeTeamID,
		AwayTeamID: f.AwayTeamID,
		KickoffAt:  kickoff,
		Status:     "UPCOMING",
	}); err != nil {
		t.Fatalf("insert match: %v", err)
	}

	t.Cleanup(func() {
		ctx := context.Background()
		steps := []struct {
			sql string
			arg any
		}{
			{`DELETE FROM matches WHERE id = $1`, f.MatchID},
			{`DELETE FROM teams WHERE id = ANY($1::text[])`, []string{f.HomeTeamID, f.AwayTeamID}},
			{`DELETE FROM leagues WHERE id = $1`, f.LeagueID},
		}
		for _, step := range steps {
			if _, err := pool.Exec(ctx, step.sql, step.arg); err != nil {
				t.Errorf("cleanup fixture: %v", err)
			}
		}
	})
	return f
}
