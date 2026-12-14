-- User followed competitions (synced across devices; complements user_favorite_teams)
CREATE TABLE IF NOT EXISTS user_followed_leagues (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    league_id  TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, league_id)
);

CREATE INDEX IF NOT EXISTS idx_user_followed_leagues_user ON user_followed_leagues(user_id);
