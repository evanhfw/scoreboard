-- name: Healthcheck :one
SELECT 1;

-- name: GetCachedSummary :one
SELECT * FROM ai_summaries WHERE cache_key = $1;

-- name: UpsertAISummary :exec
INSERT INTO ai_summaries (cache_key, summary_type, entity_id, payload_json, model, expires_at)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (cache_key) DO UPDATE
SET payload_json = EXCLUDED.payload_json,
    model = EXCLUDED.model,
    expires_at = EXCLUDED.expires_at,
    created_at = NOW();

-- name: GetMatchContext :one
SELECT m.id,
       m.league_id,
       l.name AS league_name,
       m.home_team_id,
       h.name AS home_team_name,
       h.form_last5 AS home_form,
       m.away_team_id,
       a.name AS away_team_name,
       a.form_last5 AS away_form,
       m.kickoff_at,
       m.status,
       m.minute,
       m.home_score,
       m.away_score,
       m.stadium,
       m.referee,
       m.is_big_match
FROM matches m
JOIN leagues l ON l.id = m.league_id
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE m.id = $1;

-- name: ListMatchEvents :many
SELECT minute, event_type, side, player_name, detail
FROM match_events
WHERE match_id = $1
ORDER BY created_at ASC, minute ASC;

-- name: ListTeamStandings :many
SELECT s.team_id,
       t.name AS team_name,
       s.rank,
       s.played,
       s.won,
       s.drawn,
       s.lost,
       s.gf,
       s.ga,
       s.points
FROM standings s
JOIN teams t ON t.id = s.team_id
WHERE s.league_id = $1
  AND s.season = (SELECT MAX(season) FROM standings WHERE league_id = $1)
  AND s.team_id = ANY($2::text[])
ORDER BY s.rank ASC;

-- name: ListTeamTopPlayers :many
SELECT name, position, goals, assists
FROM players
WHERE team_id = $1
ORDER BY goals DESC, assists DESC, name ASC
LIMIT $2;

-- name: GetTeamRow :one
SELECT id, league_id, name, short_name, form_last5
FROM teams
WHERE id = $1;

-- name: GetTeamStanding :one
SELECT s.team_id,
       s.league_id,
       s.rank,
       s.played,
       s.won,
       s.drawn,
       s.lost,
       s.gf,
       s.ga,
       s.points
FROM standings s
WHERE s.team_id = $1
ORDER BY s.season DESC
LIMIT 1;

-- name: ListFavoriteTeams :many
SELECT t.id AS team_id, t.name AS team_name, t.league_id
FROM user_favorite_teams f
JOIN teams t ON t.id = f.team_id
WHERE f.user_id = $1
ORDER BY t.id ASC;

-- name: ListTeamRecentMatches :many
SELECT m.id,
       m.league_id,
       m.kickoff_at,
       m.status,
       m.minute,
       m.home_score,
       m.away_score,
       m.home_team_id,
       h.name AS home_team_name,
       m.away_team_id,
       a.name AS away_team_name
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE (m.home_team_id = $1 OR m.away_team_id = $1)
  AND m.status = 'FINISHED'
ORDER BY m.kickoff_at DESC
LIMIT $2;

-- name: ListTeamUpcomingMatches :many
SELECT m.id,
       m.league_id,
       m.kickoff_at,
       m.status,
       m.minute,
       m.home_score,
       m.away_score,
       m.home_team_id,
       h.name AS home_team_name,
       m.away_team_id,
       a.name AS away_team_name
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE (m.home_team_id = $1 OR m.away_team_id = $1)
  AND m.kickoff_at >= $2
  AND m.status = 'UPCOMING'
ORDER BY m.kickoff_at ASC
LIMIT $3;

-- name: ListMatchesBetween :many
SELECT m.id,
       m.league_id,
       m.kickoff_at,
       m.status,
       m.minute,
       m.home_score,
       m.away_score,
       m.home_team_id,
       h.name AS home_team_name,
       m.away_team_id,
       a.name AS away_team_name
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE m.kickoff_at >= $1
  AND m.kickoff_at < $2
ORDER BY m.is_big_match DESC, m.kickoff_at ASC
LIMIT $3;
