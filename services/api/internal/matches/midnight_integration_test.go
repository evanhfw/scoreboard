//go:build integration

package matches

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"
	_ "time/tzdata"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"

	"github.com/pitchpulse/api/internal/platform/db/matchesdb"
)

func openTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("pgxpool.New: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Skipf("postgres unavailable: %v", err)
	}
	// Ensure latest idempotent schema (revision column & wa_alert_outbox) is applied.
	if raw, err := os.ReadFile("../../../../db/schema.sql"); err == nil {
		if _, err := pool.Exec(ctx, string(raw)); err != nil {
			pool.Close()
			t.Fatalf("apply db/schema.sql: %v", err)
		}
	}
	t.Cleanup(pool.Close)
	return pool
}

func openOptionalRedis(t *testing.T) *goredis.Client {
	t.Helper()
	addr := os.Getenv("REDIS_ADDR")
	if addr == "" {
		return nil
	}
	rdb := goredis.NewClient(&goredis.Options{Addr: addr})
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		_ = rdb.Close()
		return nil
	}
	t.Cleanup(func() { _ = rdb.Close() })
	return rdb
}

func seedMidnightFixtures(t *testing.T, ctx context.Context, pool *pgxpool.Pool, prefix string, kickoffA, kickoffB time.Time) (string, string) {
	t.Helper()
	q := matchesdb.New(pool)
	leagueA := prefix + "-lg-a"
	leagueB := prefix + "-lg-b"
	homeA, awayA := prefix+"-ha", prefix+"-aa"
	homeB, awayB := prefix+"-hb", prefix+"-ab"
	matchA, matchB := prefix+"-ma", prefix+"-mb"

	t.Cleanup(func() {
		cleanCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM matches WHERE id IN ($1, $2)`, matchA, matchB)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM teams WHERE id IN ($1, $2, $3, $4)`, homeA, awayA, homeB, awayB)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM leagues WHERE id IN ($1, $2)`, leagueA, leagueB)
	})

	for _, lg := range []matchesdb.UpsertLeagueParams{
		{ID: leagueA, Name: "League A", Country: "Test"},
		{ID: leagueB, Name: "League B", Country: "Test"},
	} {
		if err := q.UpsertLeague(ctx, lg); err != nil {
			t.Fatalf("UpsertLeague %s: %v", lg.ID, err)
		}
	}
	for _, tm := range []matchesdb.UpsertTeamParams{
		{ID: homeA, LeagueID: leagueA, Name: "Home A", ShortName: "HMA"},
		{ID: awayA, LeagueID: leagueA, Name: "Away A", ShortName: "AWA"},
		{ID: homeB, LeagueID: leagueB, Name: "Home B", ShortName: "HMB"},
		{ID: awayB, LeagueID: leagueB, Name: "Away B", ShortName: "AWB"},
	} {
		if err := q.UpsertTeam(ctx, tm); err != nil {
			t.Fatalf("UpsertTeam %s: %v", tm.ID, err)
		}
	}
	if _, err := q.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
		ID: matchA, LeagueID: leagueA, HomeTeamID: homeA, AwayTeamID: awayA,
		KickoffAt: kickoffA, Status: "LIVE", Minute: "70'", HomeScore: 1, AwayScore: 0,
	}); err != nil {
		t.Fatalf("UpsertMatch %s: %v", matchA, err)
	}
	if _, err := q.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
		ID: matchB, LeagueID: leagueB, HomeTeamID: homeB, AwayTeamID: awayB,
		KickoffAt: kickoffB, Status: "LIVE", Minute: "12'", HomeScore: 0, AwayScore: 0,
	}); err != nil {
		t.Fatalf("UpsertMatch %s: %v", matchB, err)
	}
	return matchA, matchB
}

func TestMidnightLiveVisibilityAcrossTimezonesAndDST(t *testing.T) {
	pool := openTestPool(t)
	rdb := openOptionalRedis(t)
	ctx := context.Background()

	cases := []struct {
		name         string
		tz           string
		nowLocal     string // 00:01 local time
		prevKickoff  string // 23:00 previous local evening
		todayKickoff string // 00:00:30 current local day
	}{
		{
			name:         "Asia_Jakarta_0001",
			tz:           "Asia/Jakarta",
			nowLocal:     "2026-04-10T00:01:00+07:00",
			prevKickoff:  "2026-04-09T23:00:00+07:00",
			todayKickoff: "2026-04-10T00:00:30+07:00",
		},
		{
			name:         "America_New_York_0001",
			tz:           "America/New_York",
			nowLocal:     "2026-01-15T00:01:00-05:00",
			prevKickoff:  "2026-01-14T23:00:00-05:00",
			todayKickoff: "2026-01-15T00:00:30-05:00",
		},
		{
			name:         "America_New_York_DST_SpringForward",
			tz:           "America/New_York",
			nowLocal:     "2026-03-08T00:01:00-05:00",
			prevKickoff:  "2026-03-07T23:15:00-05:00",
			todayKickoff: "2026-03-08T03:10:00-04:00",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			nowT, err := time.Parse(time.RFC3339, tc.nowLocal)
			if err != nil {
				t.Fatalf("parse nowLocal: %v", err)
			}
			prevT, _ := time.Parse(time.RFC3339, tc.prevKickoff)
			todayT, _ := time.Parse(time.RFC3339, tc.todayKickoff)

			prefix := "mid-" + tc.name
			matchPrev, matchToday := seedMidnightFixtures(t, ctx, pool, prefix, prevT, todayT)

			h := &handler{q: matchesdb.New(pool), rdb: rdb, now: func() time.Time { return nowT }}
			r := chi.NewRouter()
			r.Get("/matches", h.list)
			r.Get("/matches/{id}", h.get)

			// 1. Undated status=LIVE returns BOTH previous-evening and today live matches.
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches?status=LIVE&tz="+tc.tz, nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("undated live status = %d: %s", rec.Code, rec.Body.String())
			}
			var resp struct {
				Matches []matchOut `json:"matches"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
				t.Fatalf("unmarshal live: %v", err)
			}
			found := map[string]bool{}
			for _, m := range resp.Matches {
				found[m.ID] = true
			}
			if !found[matchPrev] || !found[matchToday] {
				t.Fatalf("undated status=LIVE missing fixtures: prev=%v today=%v", found[matchPrev], found[matchToday])
			}

			// 2. Undated status=LIVE preserves league filter.
			rec = httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches?status=LIVE&league="+prefix+"-lg-a", nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("filtered live status = %d", rec.Code)
			}
			resp.Matches = nil
			_ = json.Unmarshal(rec.Body.Bytes(), &resp)
			if len(resp.Matches) != 1 || resp.Matches[0].ID != matchPrev {
				t.Fatalf("league-filtered live = %+v, want only %s", resp.Matches, matchPrev)
			}

			// 3. Dated request respects local calendar day boundaries (excludes prev-evening kickoff).
			todayDate := nowT.Format("2006-01-02")
			rec = httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches?date="+todayDate+"&tz="+tc.tz+"&league="+prefix+"-lg-a", nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("dated status = %d", rec.Code)
			}
			resp.Matches = nil
			_ = json.Unmarshal(rec.Body.Bytes(), &resp)
			if len(resp.Matches) != 0 {
				t.Fatalf("dated query for today should exclude previous-evening kickoff, got %d matches", len(resp.Matches))
			}

			// 4. Undated status=LIVE is uncached, and detail cache invalidates on commit.
			q := matchesdb.New(pool)
			// Prime detail cache
			rec = httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches/"+matchPrev, nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("get detail status = %d", rec.Code)
			}
			// Commit a goal -> revision increments
			newRev, err := q.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
				ID: matchPrev, LeagueID: prefix + "-lg-a", HomeTeamID: prefix + "-ha", AwayTeamID: prefix + "-aa",
				KickoffAt: prevT, Status: "LIVE", Minute: "75'", HomeScore: 2, AwayScore: 0,
			})
			if err != nil {
				t.Fatalf("upsert goal: %v", err)
			}
			if newRev <= 1 {
				t.Fatalf("expected revision > 1 after score change, got %d", newRev)
			}
			InvalidateMatchDetail(ctx, rdb, matchPrev)

			// Undated live list immediately sees score 2-0 and new revision without waiting for TTL.
			rec = httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches?status=LIVE&league="+prefix+"-lg-a", nil))
			resp.Matches = nil
			_ = json.Unmarshal(rec.Body.Bytes(), &resp)
			if len(resp.Matches) != 1 || resp.Matches[0].HomeScore != 2 || resp.Matches[0].Revision != newRev {
				t.Fatalf("uncached live list = %+v, want score=2 rev=%d", resp.Matches, newRev)
			}

			// Detail endpoint sees invalidated fresh score & revision.
			rec = httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/matches/"+matchPrev, nil))
			var detail struct {
				Match matchOut `json:"match"`
			}
			_ = json.Unmarshal(rec.Body.Bytes(), &detail)
			if detail.Match.HomeScore != 2 || detail.Match.Revision != newRev {
				t.Fatalf("invalidated detail = %+v, want score=2 rev=%d", detail.Match, newRev)
			}
		})
	}
}
