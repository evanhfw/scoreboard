package ingestion

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

// TxStore executes a callback inside an atomic database transaction.
type TxStore interface {
	Store
	InTx(ctx context.Context, fn func(txStore Store, tx pgx.Tx) error) error
}

// TxCommitHook runs inside the match write transaction right before commit,
// allowing outbox rows to be written atomically with committed match changes.
type TxCommitHook func(ctx context.Context, tx pgx.Tx, events []eventbus.MatchEventOccurred, states []eventbus.MatchStateUpdated) error

type pgStore struct {
	*matchesdb.Queries
	pool *pgxpool.Pool
}

func newPGStore(pool *pgxpool.Pool) *pgStore {
	return &pgStore{Queries: matchesdb.New(pool), pool: pool}
}

func (s *pgStore) InTx(ctx context.Context, fn func(txStore Store, tx pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(s.WithTx(tx), tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (p *Poller) step(ctx context.Context) time.Duration {
	if p.leader != nil {
		ok, err := p.leader.AcquireOrRenew(ctx)
		if err != nil {
			p.log.Warn("ingestion_leader_check_failed", "err", err)
			return p.liveEvery
		}
		if !ok {
			return p.liveEvery
		}
	}
	live, upcoming := p.pollOnce(ctx)
	return p.intervalFor(live, upcoming)
}

func (p *Poller) fetchLeagueScoreboards(
	ctx context.Context,
	league LeagueInfo,
	now time.Time,
	trackedLive map[string]matchesdb.TrackedLiveMatchRow,
) (Scoreboard, error) {
	todayKey := now.Format("20060102")
	sbToday, err := fetchWithGroup(&p.group, "scoreboard:"+league.ID+":"+todayKey, func() (Scoreboard, error) {
		return p.provider.FetchScoreboard(ctx, league.ID, now)
	})
	if err != nil {
		return Scoreboard{}, err
	}

	// A restart or outage can skip the whole LIVE phase. Reconcile yesterday
	// at startup and periodically even when no live fixture was recorded.
	last := p.lastPreviousDayPoll[league.ID]
	reconcile := last.IsZero() || last.Format("20060102") != todayKey || now.Sub(last) >= 30*time.Minute
	needPrevDay := reconcile || len(trackedLive) > 0 || now.UTC().Hour() < 6 || now.In(wib).Hour() < 6
	if !needPrevDay {
		for _, snap := range p.prev {
			if snap.LeagueID != league.ID {
				continue
			}
			pending := snap.Status == "UPCOMING" && snap.KickoffAt.Before(now) && now.Sub(snap.KickoffAt) < 4*time.Hour
			if snap.Status == "LIVE" || pending {
				needPrevDay = true
				break
			}
		}
	}
	if !needPrevDay {
		return sbToday, nil
	}

	prevDay := now.AddDate(0, 0, -1)
	prevKey := prevDay.Format("20060102")
	sbPrev, err := fetchWithGroup(&p.group, "scoreboard:"+league.ID+":"+prevKey, func() (Scoreboard, error) {
		return p.provider.FetchScoreboard(ctx, league.ID, prevDay)
	})
	if err != nil {
		p.log.Warn("ingestion_prev_day_scoreboard_failed", "league", league.ID, "err", err)
		return sbToday, nil
	}

	if reconcile {
		p.lastPreviousDayPoll[league.ID] = now
	}

	byID := make(map[string]MatchInfo, len(sbToday.Matches)+len(sbPrev.Matches))
	order := make([]string, 0, len(sbToday.Matches)+len(sbPrev.Matches))
	for _, m := range sbPrev.Matches {
		_, wasTracked := trackedLive[m.ID]
		prevSnap, hadPrev := p.prev[m.ID]
		unfinished := hadPrev && (prevSnap.Status == "LIVE" || prevSnap.Status == "UPCOMING")
		final := m.Status == "FINISHED" || m.Status == "POSTPONED"
		if m.Status == "LIVE" || wasTracked || unfinished || (final && reconcile) {
			byID[m.ID] = m
			order = append(order, m.ID)
		}
	}
	for _, m := range sbToday.Matches {
		if _, exists := byID[m.ID]; !exists {
			order = append(order, m.ID)
		}
		byID[m.ID] = m
	}

	merged := make([]MatchInfo, 0, len(order))
	for _, id := range order {
		merged = append(merged, byID[id])
	}
	sbToday.Matches = merged
	return sbToday, nil
}

func (p *Poller) commitMatch(
	ctx context.Context,
	m MatchInfo,
	details MatchDetails,
	summaryOK bool,
	now time.Time,
) (matchSnapshot, []eventbus.MatchEventOccurred, *eventbus.MatchStateUpdated, error) {
	before, hadBefore := p.prev[m.ID]
	snap := snapshotFromMatch(m)
	// Preserve previously known events when summary fetch failed or was skipped.
	if hadBefore && len(before.Events) > 0 {
		snap.Events = append([]EventInfo(nil), before.Events...)
	}
	if summaryOK {
		known := make(map[string]bool, len(snap.Events))
		for _, ev := range snap.Events {
			known[ev.ID] = true
		}
		for _, ev := range details.Events {
			if !known[ev.ID] {
				snap.Events = append(snap.Events, ev)
			}
		}
	}

	var committedEvents []eventbus.MatchEventOccurred
	var committedState *eventbus.MatchStateUpdated

	runWrites := func(st Store, tx pgx.Tx) error {
		if err := p.upsertTeamsWithStore(ctx, st, m); err != nil {
			return err
		}
		rev, err := st.UpsertMatchReturningRevision(ctx, matchesdb.UpsertMatchParams{
			ID:         m.ID,
			LeagueID:   m.LeagueID,
			HomeTeamID: m.HomeTeam.ID,
			AwayTeamID: m.AwayTeam.ID,
			KickoffAt:  m.KickoffAt,
			Status:     m.Status,
			Minute:     m.Minute,
			HomeScore:  databaseStat(m.HomeScore),
			AwayScore:  databaseStat(m.AwayScore),
			Stadium:    m.Stadium,
			Referee:    m.Referee,
			IsBigMatch: m.IsBigMatch,
		})
		if err != nil {
			return err
		}
		if summaryOK {
			if err := saveDetails(ctx, st, tx, m.ID, details); err != nil {
				return err
			}
			if hadBefore && len(snap.Events) > len(before.Events) && rev == before.Revision {
				bumped, err := st.BumpMatchRevision(ctx, m.ID)
				if err != nil {
					return err
				}
				rev = bumped
			}
		}
		snap.Revision = rev

		if hadBefore {
			committedEvents, committedState = diffMatch(before, snap, now)
			// A missed game needs a final state, not a replay of every goal.
			if before.Status == "UPCOMING" && snap.Status == "FINISHED" {
				committedEvents = nil
			}
		}
		if p.txHook != nil && tx != nil && (len(committedEvents) > 0 || committedState != nil) {
			var states []eventbus.MatchStateUpdated
			if committedState != nil {
				states = []eventbus.MatchStateUpdated{*committedState}
			}
			if err := p.txHook(ctx, tx, committedEvents, states); err != nil {
				return err
			}
		}
		return nil
	}

	if txStore, ok := p.store.(TxStore); ok {
		if err := txStore.InTx(ctx, runWrites); err != nil {
			return matchSnapshot{}, nil, nil, err
		}
	} else {
		if err := runWrites(p.store, nil); err != nil {
			return matchSnapshot{}, nil, nil, err
		}
	}

	return snap, committedEvents, committedState, nil
}

func (p *Poller) upsertTeamsWithStore(ctx context.Context, st Store, m MatchInfo) error {
	// Continental/cup competitions (including configured ones like uefa.champions)
	// must never overwrite a club's domestic league_id.
	preserveExisting := !isDomesticLeague(m.LeagueID)
	if !preserveExisting {
		if espn, ok := p.provider.(*ESPNProvider); ok {
			_, configured := espn.broadcasts[m.LeagueID]
			preserveExisting = !configured
		}
	}
	for _, team := range []TeamInfo{m.HomeTeam, m.AwayTeam} {
		if team.ID == "" {
			continue
		}
		if preserveExisting {
			if err := st.EnsureTeam(ctx, matchesdb.EnsureTeamParams{
				ID: team.ID, LeagueID: m.LeagueID, Name: team.Name, ShortName: team.ShortName, LogoUrl: team.LogoURL,
			}); err != nil {
				return err
			}
			continue
		}
		if err := st.UpsertTeam(ctx, matchesdb.UpsertTeamParams{
			ID:        team.ID,
			LeagueID:  m.LeagueID,
			Name:      team.Name,
			ShortName: team.ShortName,
			LogoUrl:   team.LogoURL,
			Venue:     team.Venue,
			FormLast5: team.Form,
		}); err != nil {
			return err
		}
	}
	return nil
}

func saveDetails(ctx context.Context, st Store, tx pgx.Tx, matchID string, details MatchDetails) error {
	if err := st.UpdateMatchDetails(ctx, matchesdb.UpdateMatchDetailsParams{
		ID:           matchID,
		StatsJson:    defaultJSON(details.Stats, "[]"),
		LineupsJson:  defaultJSON(details.Lineups, "{}"),
		MomentumJson: defaultJSON(details.Momentum, "[]"),
	}); err != nil {
		return err
	}
	// Keep lineup links usable before the full squad sync. Never replace a
	// player's season totals or current club with historical lineup data.
	if tx != nil && len(details.Lineups) > 0 {
		_, err := tx.Exec(ctx, `
            INSERT INTO players(id,team_id,name,position,jersey_number)
            SELECT entry.id, CASE side WHEN 'home' THEN m.home_team_id ELSE m.away_team_id END,
                   entry.name, COALESCE(entry.position,''), COALESCE(entry.jersey,0)
            FROM matches m CROSS JOIN (VALUES ('home'),('away')) AS sides(side)
            CROSS JOIN LATERAL jsonb_to_recordset(m.lineups_json->side)
                AS entry(id text,name text,position text,jersey int)
            WHERE m.id=$1 AND entry.id<>'' AND entry.name<>''
            ON CONFLICT(id) DO NOTHING`, matchID)
		if err != nil {
			return err
		}
	}
	for _, ev := range details.Events {
		if err := st.UpsertMatchEvent(ctx, matchesdb.UpsertMatchEventParams{
			ID:         ev.ID,
			MatchID:    matchID,
			Minute:     ev.Minute,
			EventType:  ev.EventType,
			Side:       ev.Side,
			PlayerID:   ev.PlayerID,
			PlayerName: ev.PlayerName,
			Detail:     ev.Detail,
		}); err != nil {
			return err
		}
	}

	return nil
}
