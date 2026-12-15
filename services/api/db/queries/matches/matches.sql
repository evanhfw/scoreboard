-- name: UpsertLeague :exec
INSERT INTO leagues (id, name, country, logo_url, broadcast_label)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    country = EXCLUDED.country,
    logo_url = EXCLUDED.logo_url,
    broadcast_label = EXCLUDED.broadcast_label,
    updated_at = NOW();

-- name: UpsertTeam :exec
INSERT INTO teams (id, league_id, name, short_name, logo_url, venue, form_last5)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (id) DO UPDATE SET
    league_id = EXCLUDED.league_id,
    name = EXCLUDED.name,
    short_name = EXCLUDED.short_name,
    logo_url = COALESCE(NULLIF(EXCLUDED.logo_url, ''), teams.logo_url),
    venue = COALESCE(NULLIF(EXCLUDED.venue, ''), teams.venue),
    form_last5 = COALESCE(NULLIF(EXCLUDED.form_last5, ''), teams.form_last5),
    updated_at = NOW();

-- name: UpsertMatch :exec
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
    updated_at = NOW();

-- name: UpsertMatchReturningRevision :one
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
RETURNING revision;

-- name: BumpMatchRevision :one
UPDATE matches
SET revision = revision + 1, updated_at = NOW()
WHERE id = $1
RETURNING revision;

-- name: UpdateMatchDetails :exec
UPDATE matches
SET stats_json = $2, lineups_json = $3, momentum_json = $4, updated_at = NOW()
WHERE id = $1;

-- name: UpsertMatchEvent :exec
INSERT INTO match_events (id, match_id, minute, event_type, side, player_id, player_name, detail)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (id) DO UPDATE SET
    minute = EXCLUDED.minute,
    event_type = EXCLUDED.event_type,
    side = EXCLUDED.side,
    player_id = EXCLUDED.player_id,
    player_name = EXCLUDED.player_name,
    detail = EXCLUDED.detail;

-- name: UpsertPlayer :exec
INSERT INTO players (id, team_id, name, position, jersey_number, goals, assists, stats_json)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (id) DO UPDATE SET
    team_id = EXCLUDED.team_id,
    name = EXCLUDED.name,
    position = EXCLUDED.position,
    jersey_number = EXCLUDED.jersey_number,
    goals = EXCLUDED.goals,
    assists = EXCLUDED.assists,
    stats_json = EXCLUDED.stats_json,
    updated_at = NOW();

-- name: GetLeague :one
SELECT id, name, country, logo_url, broadcast_label
FROM leagues
WHERE id = $1;

-- name: GetTeam :one
SELECT id, league_id, name, short_name, logo_url, venue, form_last5
FROM teams
WHERE id = $1;

-- name: GetPlayer :one
SELECT id, team_id, name, position, jersey_number, goals, assists, stats_json
FROM players
WHERE id = $1;

-- name: ListMatches :many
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
WHERE m.kickoff_at >= $1
  AND m.kickoff_at < $2
  AND ($3::text = '' OR m.league_id = $3::text)
  AND ($4::text = '' OR m.status = $4::text)
ORDER BY m.kickoff_at ASC, m.id ASC;

-- name: ListLiveMatches :many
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
ORDER BY m.kickoff_at ASC, m.id ASC;

-- name: ListTrackedLiveMatches :many
SELECT
    id, league_id, home_team_id, away_team_id, kickoff_at, status, minute,
    home_score, away_score, stadium, referee, is_big_match, revision
FROM matches
WHERE status = 'LIVE'
ORDER BY kickoff_at ASC, id ASC;

-- name: GetMatch :one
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
WHERE m.id = $1;

-- name: ListMatchEvents :many
SELECT id, match_id, minute, event_type, side, player_id, player_name, detail
FROM match_events
WHERE match_id = $1
ORDER BY created_at ASC, id ASC;

-- name: SearchTeams :many
SELECT id, name, short_name, logo_url, league_id
FROM teams
WHERE name ILIKE '%' || $1::text || '%' OR short_name ILIKE '%' || $1::text || '%'
ORDER BY name ASC
LIMIT $2;

-- name: SearchPlayers :many
SELECT p.id, p.name, p.team_id, t.name AS team_name
FROM players p
JOIN teams t ON t.id = p.team_id
WHERE p.name ILIKE '%' || $1::text || '%'
ORDER BY p.name ASC
LIMIT $2;

-- name: SearchMatches :many
SELECT
    m.id, m.kickoff_at, m.status,
    h.name AS home_name, a.name AS away_name,
    l.name AS league_name
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
JOIN leagues l ON l.id = m.league_id
WHERE h.name ILIKE '%' || $1::text || '%'
   OR a.name ILIKE '%' || $1::text || '%'
   OR h.short_name ILIKE '%' || $1::text || '%'
   OR a.short_name ILIKE '%' || $1::text || '%'
ORDER BY m.kickoff_at DESC
LIMIT $2;

-- name: NextFixturesByTeam :many
SELECT
    m.id AS match_id, m.kickoff_at,
    CASE WHEN m.home_team_id = $1 THEN m.away_team_id ELSE m.home_team_id END::text AS opponent_id,
    CASE WHEN m.home_team_id = $1 THEN a.name ELSE h.name END::text AS opponent_name,
    CASE WHEN m.home_team_id = $1 THEN a.short_name ELSE h.short_name END::text AS opponent_short_name,
    CASE WHEN m.home_team_id = $1 THEN a.logo_url ELSE h.logo_url END::text AS opponent_logo_url
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE (m.home_team_id = $1 OR m.away_team_id = $1)
  AND m.status = 'UPCOMING'
  AND m.kickoff_at >= NOW()
ORDER BY m.kickoff_at ASC
LIMIT $2;

-- name: FinishedMatchesByTeam :many
SELECT id, home_team_id, away_team_id, home_score, away_score, kickoff_at
FROM matches
WHERE (home_team_id = $1 OR away_team_id = $1)
  AND status = 'FINISHED'
ORDER BY kickoff_at ASC
LIMIT $2;

-- name: EnsureTeam :exec
INSERT INTO teams (id, league_id, name, short_name, logo_url)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (id) DO NOTHING;

-- name: PreviousMeetings :many
SELECT m.id, m.kickoff_at, h.name AS home_name, a.name AS away_name, m.home_score, m.away_score
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE m.status = 'FINISHED' AND m.kickoff_at < $3
  AND ((m.home_team_id = $1 AND m.away_team_id = $2)
    OR (m.home_team_id = $2 AND m.away_team_id = $1))
ORDER BY m.kickoff_at DESC
LIMIT 5;
