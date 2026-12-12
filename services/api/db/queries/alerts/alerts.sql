-- name: Healthcheck :one
SELECT 1;

-- name: ListWAAlertRules :many
SELECT * FROM wa_alert_rules
WHERE user_id = $1
ORDER BY created_at DESC;

-- name: GetWAAlertRule :one
SELECT * FROM wa_alert_rules
WHERE id = $1 AND user_id = $2;

-- name: CreateWAAlertRule :one
INSERT INTO wa_alert_rules (
    user_id, phone_e164, target_type, target_id, condition_type, quiet_start, quiet_end, is_enabled
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: UpdateWAAlertRule :one
UPDATE wa_alert_rules
SET phone_e164     = $3,
    target_type    = $4,
    target_id      = $5,
    condition_type = $6,
    quiet_start    = $7,
    quiet_end      = $8,
    is_enabled     = $9
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: DeleteWAAlertRule :execrows
DELETE FROM wa_alert_rules
WHERE id = $1 AND user_id = $2;

-- name: ListEnabledWAAlertRules :many
SELECT r.*
FROM wa_alert_rules r
JOIN users u ON u.id = r.user_id
WHERE r.is_enabled AND u.role = 'VIP'
ORDER BY r.created_at;

-- name: UserFavoriteTeamExists :one
SELECT EXISTS(
    SELECT 1 FROM user_favorite_teams WHERE user_id = $1 AND team_id = $2
) AS found;

-- name: UserPinnedMatchExists :one
SELECT EXISTS(
    SELECT 1 FROM user_pinned_matches WHERE user_id = $1 AND match_id = $2
) AS found;

-- name: ListUpcomingKickoffs :many
SELECT m.id, m.home_team_id, m.away_team_id, m.kickoff_at, m.is_big_match,
       h.name AS home_team, a.name AS away_team
FROM matches m
JOIN teams h ON h.id = m.home_team_id
JOIN teams a ON a.id = m.away_team_id
WHERE m.status = 'UPCOMING' AND m.kickoff_at > $1 AND m.kickoff_at <= $2
ORDER BY m.kickoff_at;
