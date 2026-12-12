# TICKET-02: ESPN Provider Adapter, Adaptive Poller & Match/Analytics API [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-01, 03, 04, 05, 06)
- **Blocked By:** TICKET-00

## Owned Files
- `services/api/internal/ingestion/*`
- `services/api/internal/matches/*`
- `services/api/internal/analytics/*`
- `services/api/db/queries/matches.sql`
- `services/api/db/queries/standings.sql`

## Scope & Requirements
1. **Provider Interface & ESPN Adapter (`internal/ingestion`):**
   - Definisikan interface `FootballDataProvider` (`FetchScoreboard`, `FetchMatchSummary`, `FetchStandings`, `FetchTeamRoster`) supaya nanti mudah swap ke API-Football/Sportmonks.
   - Implementasikan `ESPNProvider` memakai endpoint publik `site.api.espn.com/apis/site/v2/sports/soccer/{league}/...` + muat `config/broadcasts.json` untuk mengisi `broadcast_label`.
   - **Adaptive Poller + Singleflight:** Poll tiap `POLL_INTERVAL_LIVE_SEC` (20s) saat ada laga `LIVE`, `POLL_INTERVAL_UPCOMING_SEC` (300s) saat ada laga hari ini, `POLL_INTERVAL_IDLE_SEC` (1800s) saat idle. Lindungi fetch dengan `golang.org/x/sync/singleflight`.
   - **Sync-to-Postgres:** UPSERT ke `leagues`, `teams`, `matches`, `match_events`, `standings`, `players`. Bandingkan state lama vs baru → jika ada skor/event baru, publish `MatchEventOccurred` & `MatchStateUpdated` ke `internal/platform/eventbus`.
2. **Matches & `.ics` API (`internal/matches`):**
   - Semua endpoint **100% membaca dari Postgres + Redis cache** (zero direct ESPN call).
   - `GET /api/v1/matches?date=YYYY-MM-DD&league=&status=`, `GET /api/v1/matches/{id}`, `GET /api/v1/matches/{id}/ics` (generate valid RFC 5545 `.ics` per pertandingan dalam WIB), `GET /api/v1/search?q=` (pencarian cepat tim/pemain/laga untuk `⌘K`, 0 LLM call).
3. **Analytics API (`internal/analytics`):**
   - `GET /api/v1/leagues/{id}/standings`, `GET /api/v1/leagues/{id}/leaders` (Top Scorers & Assists), `GET /api/v1/teams/{id}` (termasuk Fixture Difficulty Rating 5 laga ke depan & Points Progression), `GET /api/v1/players/{id}` (Radar metrics + compare).

## Acceptance Criteria & Verification
- Unit test ESPN JSON parser dengan fixture sample + test `.ics` generator + test diff event publisher lulus (`go test ./internal/ingestion/... ./internal/matches/... ./internal/analytics/...`).

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-02-go-ingestion.md`. Implementasikan `internal/ingestion`, `internal/matches`, dan `internal/analytics` dengan prinsip Sync-to-Postgres (frontend tidak pernah hit ESPN langsung). Batasi edit hanya pada Owned Files.
