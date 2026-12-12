-- User personalization queries used by internal/users.

-- name: ListFavoriteTeamIDs :many
SELECT team_id FROM user_favorite_teams WHERE user_id = $1 ORDER BY created_at;

-- name: DeleteFavoriteTeams :exec
DELETE FROM user_favorite_teams WHERE user_id = $1;

-- name: AddFavoriteTeams :exec
INSERT INTO user_favorite_teams (user_id, team_id)
SELECT sqlc.arg(user_id), t.id
FROM teams t
WHERE t.id = ANY(sqlc.arg(team_ids)::text[])
ON CONFLICT DO NOTHING;

-- name: ListPinnedMatchIDs :many
SELECT match_id FROM user_pinned_matches WHERE user_id = $1 ORDER BY pinned_at DESC;

-- name: PinMatch :exec
INSERT INTO user_pinned_matches (user_id, match_id)
SELECT sqlc.arg(user_id), m.id
FROM matches m
WHERE m.id = sqlc.arg(match_id)
ON CONFLICT DO NOTHING;

-- name: UnpinMatch :exec
DELETE FROM user_pinned_matches WHERE user_id = $1 AND match_id = $2;

-- name: UpdateSpoilerFreeDefault :one
UPDATE users
SET spoiler_free_default = $2, updated_at = NOW()
WHERE id = $1
RETURNING id, email, name, role, spoiler_free_default;
