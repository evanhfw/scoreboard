-- Session and user queries used by internal/auth.

-- name: GetSessionUser :one
SELECT u.id, u.email, u.name, u.role, u.spoiler_free_default
FROM sessions s
JOIN users u ON u.id = s.user_id
WHERE s.id = $1 AND s.expires_at > NOW();

-- name: CreateSession :exec
INSERT INTO sessions (id, user_id, expires_at)
VALUES ($1, $2, $3);

-- name: DeleteSession :exec
DELETE FROM sessions WHERE id = $1;

-- name: DeleteExpiredSessions :exec
DELETE FROM sessions WHERE expires_at < NOW();

-- name: CreateUser :one
INSERT INTO users (email, password_hash, name)
VALUES ($1, $2, $3)
ON CONFLICT (email) DO NOTHING
RETURNING id, email, name, role, spoiler_free_default;

-- name: GetUserByEmail :one
SELECT id, email, password_hash, name, role, spoiler_free_default
FROM users
WHERE lower(email) = lower($1);

-- name: GetUserByID :one
SELECT id, email, name, role, spoiler_free_default
FROM users
WHERE id = $1;

-- name: GetUserByOAuth :one
SELECT u.id, u.email, u.name, u.role, u.spoiler_free_default
FROM user_oauth_accounts a
JOIN users u ON u.id = a.user_id
WHERE a.provider = $1 AND a.provider_user_id = $2;

-- name: LinkOAuthAccount :exec
INSERT INTO user_oauth_accounts (provider, provider_user_id, user_id)
VALUES ($1, $2, $3)
ON CONFLICT (provider, provider_user_id) DO NOTHING;

-- name: AddFavoriteTeams :exec
INSERT INTO user_favorite_teams (user_id, team_id)
SELECT sqlc.arg(user_id), unnest(sqlc.arg(team_ids)::text[])
ON CONFLICT DO NOTHING;
