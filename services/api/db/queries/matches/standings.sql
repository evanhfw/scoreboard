-- name: UpsertStanding :exec
INSERT INTO standings (league_id, season, team_id, rank, played, won, drawn, lost, gf, ga, gd, points, form, progression_json)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, COALESCE($14::jsonb, '[]'::jsonb))
ON CONFLICT (league_id, season, team_id) DO UPDATE SET
    rank = EXCLUDED.rank,
    played = EXCLUDED.played,
    won = EXCLUDED.won,
    drawn = EXCLUDED.drawn,
    lost = EXCLUDED.lost,
    gf = EXCLUDED.gf,
    ga = EXCLUDED.ga,
    gd = EXCLUDED.gd,
    points = EXCLUDED.points,
    form = EXCLUDED.form,
    progression_json = CASE
        WHEN EXCLUDED.progression_json <> '[]'::jsonb THEN EXCLUDED.progression_json
        WHEN standings.played = EXCLUDED.played AND standings.points = EXCLUDED.points THEN standings.progression_json
        ELSE '[]'::jsonb
    END,
    updated_at = NOW();

-- name: ListStandings :many
SELECT
    s.league_id, s.season, s.team_id, s.rank, s.played, s.won, s.drawn, s.lost,
    s.gf, s.ga, s.gd, s.points, s.form, s.progression_json,
    t.name AS team_name, t.short_name AS team_short_name, t.logo_url AS team_logo_url
FROM standings s
JOIN teams t ON t.id = s.team_id
WHERE s.league_id = $1 AND s.season = $2
ORDER BY s.rank ASC;

-- name: LatestSeason :one
SELECT COALESCE(MAX(season), '')::text AS season
FROM standings
WHERE league_id = $1;

-- name: TopScorers :many
SELECT p.id AS player_id, p.name AS player_name, p.team_id, t.name AS team_name, p.goals AS value
FROM players p
JOIN teams t ON t.id = p.team_id
WHERE t.league_id = $1 AND p.goals > 0
ORDER BY p.goals DESC, p.name ASC
LIMIT $2;

-- name: TopAssists :many
SELECT p.id AS player_id, p.name AS player_name, p.team_id, t.name AS team_name, p.assists AS value
FROM players p
JOIN teams t ON t.id = p.team_id
WHERE t.league_id = $1 AND p.assists > 0
ORDER BY p.assists DESC, p.name ASC
LIMIT $2;
