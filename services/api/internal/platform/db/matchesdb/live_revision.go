package matchesdb

import (
	"context"
	"time"
)

const upsertMatchReturningRevision = `-- name: UpsertMatchReturningRevision :one
INSERT INTO matches (id, league_id, home_team_id, away_team_id, kickoff_at, status, minute, home_score, away_score, stadium, referee, is_big_match)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
ON CONFLICT (id) DO UPDATE SET
    league_id = EXCLUDED.league_id,
    home_team_id = EXCLUDED.home_team_id,
    away_team_id = EXCLUDED.away_team_id,
    kickoff_at = EXCLUDED.kickoff_at,
    status = EXCLUDED.status,
    minute = EXCLUDED.minute,
    home_score = EXCLUDED.home_score,
    away_score = EXCLUDED.away_score,
    stadium = EXCLUDED.stadium,
    referee = EXCLUDED.referee,
    is_big_match = EXCLUDED.is_big_match,
    revision = CASE
        WHEN matches.status IS DISTINCT FROM EXCLUDED.status
          OR matches.minute IS DISTINCT FROM EXCLUDED.minute
          OR matches.home_score IS DISTINCT FROM EXCLUDED.home_score
          OR matches.away_score IS DISTINCT FROM EXCLUDED.away_score
          OR matches.kickoff_at IS DISTINCT FROM EXCLUDED.kickoff_at
          OR matches.stadium IS DISTINCT FROM EXCLUDED.stadium
          OR matches.referee IS DISTINCT FROM EXCLUDED.referee
          OR matches.is_big_match IS DISTINCT FROM EXCLUDED.is_big_match
        THEN matches.revision + 1
        ELSE matches.revision
    END,
    updated_at = NOW()
RETURNING revision
`

func (q *Queries) UpsertMatchReturningRevision(ctx context.Context, arg UpsertMatchParams) (int64, error) {
	row := q.db.QueryRow(ctx, upsertMatchReturningRevision,
		arg.ID,
		arg.LeagueID,
		arg.HomeTeamID,
		arg.AwayTeamID,
		arg.KickoffAt,
		arg.Status,
		arg.Minute,
		arg.HomeScore,
		arg.AwayScore,
		arg.Stadium,
		arg.Referee,
		arg.IsBigMatch,
	)
	var revision int64
	err := row.Scan(&revision)
	return revision, err
}

const bumpMatchRevision = `-- name: BumpMatchRevision :one
UPDATE matches
SET revision = revision + 1, updated_at = NOW()
WHERE id = $1
RETURNING revision
`

func (q *Queries) BumpMatchRevision(ctx context.Context, id string) (int64, error) {
	row := q.db.QueryRow(ctx, bumpMatchRevision, id)
	var revision int64
	err := row.Scan(&revision)
	return revision, err
}

const listLiveMatches = `-- name: ListLiveMatches :many
SELECT
    m.id, m.league_id, m.home_team_id, m.away_team_id, m.kickoff_at, m.status, m.minute,
    m.home_score, m.away_score, m.stadium, m.referee, m.is_big_match,
    m.stats_json, m.lineups_json, m.momentum_json, m.revision, m.updated_at,
    h.name AS home_name, h.short_name AS home_short_name, h.logo_url AS home_logo_url,
    a.name AS away_name, a.short_name AS away_short_name, a.logo_url AS away_logo_url,
    l.name AS league_name, l.broadcast_label, l.logo_url AS league_logo_url,
    (SELECT count(*) FROM match_events e WHERE e.match_id = m.id AND e.side = 'home' AND e.event_type = 'red') AS home_red_cards,
    (SELECT count(*) FROM match_events e WHERE e.match_id = m.id AND e.side = 'away' AND e.event_type = 'red') AS away_red_cards
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
JOIN leagues l ON l.id = m.league_id
WHERE m.status = 'LIVE'
  AND ($1::text = '' OR m.league_id = $1::text)
ORDER BY m.kickoff_at ASC, m.id ASC
`

func (q *Queries) ListLiveMatches(ctx context.Context, leagueID string) ([]ListMatchesRow, error) {
	rows, err := q.db.Query(ctx, listLiveMatches, leagueID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []ListMatchesRow{}
	for rows.Next() {
		var i ListMatchesRow
		if err := rows.Scan(
			&i.ID,
			&i.LeagueID,
			&i.HomeTeamID,
			&i.AwayTeamID,
			&i.KickoffAt,
			&i.Status,
			&i.Minute,
			&i.HomeScore,
			&i.AwayScore,
			&i.Stadium,
			&i.Referee,
			&i.IsBigMatch,
			&i.StatsJson,
			&i.LineupsJson,
			&i.MomentumJson,
			&i.Revision,
			&i.UpdatedAt,
			&i.HomeName,
			&i.HomeShortName,
			&i.HomeLogoUrl,
			&i.AwayName,
			&i.AwayShortName,
			&i.AwayLogoUrl,
			&i.LeagueName,
			&i.BroadcastLabel,
			&i.LeagueLogoUrl,
			&i.HomeRedCards,
			&i.AwayRedCards,
		); err != nil {
			return nil, err
		}
		items = append(items, i)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}

const listTrackedLiveMatches = `-- name: ListTrackedLiveMatches :many
SELECT
    id, league_id, home_team_id, away_team_id, kickoff_at, status, minute,
    home_score, away_score, stadium, referee, is_big_match, revision
FROM matches
WHERE status = 'LIVE'
ORDER BY kickoff_at ASC, id ASC
`

type TrackedLiveMatchRow struct {
	ID         string    `json:"id"`
	LeagueID   string    `json:"league_id"`
	HomeTeamID string    `json:"home_team_id"`
	AwayTeamID string    `json:"away_team_id"`
	KickoffAt  time.Time `json:"kickoff_at"`
	Status     string    `json:"status"`
	Minute     string    `json:"minute"`
	HomeScore  int32     `json:"home_score"`
	AwayScore  int32     `json:"away_score"`
	Stadium    string    `json:"stadium"`
	Referee    string    `json:"referee"`
	IsBigMatch bool      `json:"is_big_match"`
	Revision   int64     `json:"revision"`
}

func (q *Queries) ListTrackedLiveMatches(ctx context.Context) ([]TrackedLiveMatchRow, error) {
	rows, err := q.db.Query(ctx, listTrackedLiveMatches)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []TrackedLiveMatchRow{}
	for rows.Next() {
		var i TrackedLiveMatchRow
		if err := rows.Scan(
			&i.ID,
			&i.LeagueID,
			&i.HomeTeamID,
			&i.AwayTeamID,
			&i.KickoffAt,
			&i.Status,
			&i.Minute,
			&i.HomeScore,
			&i.AwayScore,
			&i.Stadium,
			&i.Referee,
			&i.IsBigMatch,
			&i.Revision,
		); err != nil {
			return nil, err
		}
		items = append(items, i)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}
