-- PitchPulse PostgreSQL Schema (Source of Truth)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. FOOTBALL CORE (Populated by internal/ingestion, Read-Heavy)
-- ============================================================================
CREATE TABLE IF NOT EXISTS leagues (
    id              TEXT PRIMARY KEY,              -- e.g. 'idn.1', 'eng.1'
    name            TEXT NOT NULL,
    country         TEXT NOT NULL DEFAULT '',
    logo_url        TEXT NOT NULL DEFAULT '',
    broadcast_label TEXT NOT NULL DEFAULT '',      -- e.g. 'Indosiar • Vidio'
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teams (
    id              TEXT PRIMARY KEY,
    league_id       TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    short_name      TEXT NOT NULL,
    logo_url        TEXT NOT NULL DEFAULT '',
    venue           TEXT NOT NULL DEFAULT '',
    form_last5      TEXT NOT NULL DEFAULT '',      -- e.g. 'WWDLW'
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teams_league ON teams(league_id);

CREATE TABLE IF NOT EXISTS matches (
    id              TEXT PRIMARY KEY,
    league_id       TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
    home_team_id    TEXT NOT NULL REFERENCES teams(id),
    away_team_id    TEXT NOT NULL REFERENCES teams(id),
    kickoff_at      TIMESTAMPTZ NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('UPCOMING', 'LIVE', 'FINISHED', 'POSTPONED')),
    minute          TEXT NOT NULL DEFAULT '',      -- e.g. '67'', 'HT', 'FT'
    home_score      INT NOT NULL DEFAULT 0,
    away_score      INT NOT NULL DEFAULT 0,
    stadium         TEXT NOT NULL DEFAULT '',
    referee         TEXT NOT NULL DEFAULT '',
    is_big_match    BOOLEAN NOT NULL DEFAULT FALSE,
    stats_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
    lineups_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    momentum_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
    revision        BIGINT NOT NULL DEFAULT 1,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE matches ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_matches_kickoff ON matches(kickoff_at);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_league_kickoff ON matches(league_id, kickoff_at);

CREATE TABLE IF NOT EXISTS match_events (
    id              TEXT PRIMARY KEY,
    match_id        TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    minute          TEXT NOT NULL,
    event_type      TEXT NOT NULL,                 -- 'goal', 'yellow', 'red', 'sub', 'shot'
    side            TEXT NOT NULL CHECK (side IN ('home', 'away')),
    player_id       TEXT NOT NULL DEFAULT '',
    player_name     TEXT NOT NULL,
    detail          TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id);

CREATE TABLE IF NOT EXISTS standings (
    league_id       TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
    season          TEXT NOT NULL,
    team_id         TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    rank            INT NOT NULL,
    played          INT NOT NULL DEFAULT 0,
    won             INT NOT NULL DEFAULT 0,
    drawn           INT NOT NULL DEFAULT 0,
    lost            INT NOT NULL DEFAULT 0,
    gf              INT NOT NULL DEFAULT 0,
    ga              INT NOT NULL DEFAULT 0,
    gd              INT NOT NULL DEFAULT 0,
    points          INT NOT NULL DEFAULT 0,
    form            TEXT NOT NULL DEFAULT '',
    progression_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (league_id, season, team_id)
);

CREATE TABLE IF NOT EXISTS players (
    id              TEXT PRIMARY KEY,
    team_id         TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    position        TEXT NOT NULL DEFAULT '',
    jersey_number   INT NOT NULL DEFAULT 0,
    goals           INT NOT NULL DEFAULT 0,
    assists         INT NOT NULL DEFAULT 0,
    stats_json      JSONB NOT NULL DEFAULT '{}'::jsonb, -- Radar metrics & per-90 stats
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_players_team ON players(team_id);

-- ============================================================================
-- 2. AUTH & USER PERSONALIZATION (Owned by internal/auth & internal/users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                TEXT NOT NULL UNIQUE,
    name                 TEXT NOT NULL,
    role                 TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (role IN ('PUBLIC', 'VIP')),
    spoiler_free_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_oauth_accounts (
    provider         TEXT NOT NULL,                -- 'google', 'github'
    provider_user_id TEXT NOT NULL,
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (provider, provider_user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
    id          TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_favorite_teams (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, team_id)
);

CREATE TABLE IF NOT EXISTS user_pinned_matches (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    pinned_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, match_id)
);

-- ============================================================================
-- 3. AI SHARED CACHE & VIP SMART WA ALERTS (Owned by internal/ai & internal/alerts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS ai_summaries (
    cache_key    TEXT PRIMARY KEY,                 -- e.g. 'preview:m123', 'brief:persija:2026-12-12'
    summary_type TEXT NOT NULL CHECK (summary_type IN ('preview', 'catchup', 'recap', 'daily_brief')),
    entity_id    TEXT NOT NULL,
    payload_json JSONB NOT NULL,
    model        TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at   TIMESTAMPTZ                       -- NULL means permanent (e.g. post-match recap)
);
CREATE INDEX IF NOT EXISTS idx_ai_summaries_entity ON ai_summaries(summary_type, entity_id);

CREATE TABLE IF NOT EXISTS wa_alert_rules (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone_e164     TEXT NOT NULL,                  -- e.g. '6281234567890'
    target_type    TEXT NOT NULL CHECK (target_type IN ('BIG_MATCH', 'FAV_TEAM', 'PINNED_MATCH')),
    target_id      TEXT NOT NULL DEFAULT '',
    condition_type TEXT NOT NULL,                  -- 'GOAL_OR_RED', 'DRAW_MIN_75', 'KICKOFF_15M'
    quiet_start    TIME NOT NULL DEFAULT '01:00',
    quiet_end      TIME NOT NULL DEFAULT '05:00',
    is_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wa_rules_user ON wa_alert_rules(user_id);

CREATE TABLE IF NOT EXISTS wa_alert_outbox (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dedup_key       TEXT NOT NULL UNIQUE,
    rule_id         UUID NOT NULL REFERENCES wa_alert_rules(id) ON DELETE CASCADE,
    match_id        TEXT NOT NULL,
    event_key       TEXT NOT NULL,
    phone_e164      TEXT NOT NULL,
    body            TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DELIVERED', 'FAILED', 'EXPIRED', 'AMBIGUOUS')),
    attempts        INT NOT NULL DEFAULT 0,
    max_attempts    INT NOT NULL DEFAULT 5,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ,
    last_error      TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivered_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wa_outbox_pending ON wa_alert_outbox(next_attempt_at) WHERE status = 'PENDING';

-- User followed competitions (synced across devices; complements user_favorite_teams)
CREATE TABLE IF NOT EXISTS user_followed_leagues (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    league_id  TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, league_id)
);

CREATE INDEX IF NOT EXISTS idx_user_followed_leagues_user ON user_followed_leagues(user_id);
