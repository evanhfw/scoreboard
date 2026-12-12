# TICKET-03: SSE Realtime Hub & VIP Smart WA Alerts (External WAHA) [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-01, 02, 04, 05, 06)
- **Blocked By:** TICKET-00

## Owned Files
- `services/api/internal/realtime/*`
- `services/api/internal/alerts/*`
- `services/api/db/queries/alerts.sql`

## Scope & Requirements
1. **SSE Realtime Hub (`internal/realtime`):**
   - Subscribe ke `internal/platform/eventbus` (`MatchEventOccurred`, `MatchStateUpdated`).
   - Endpoint `GET /api/v1/stream/matches?ids=m1,m2` (Server-Sent Events): kirim header `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`, heartbeat comment tiap 25 detik, dan clean disconnect via `r.Context().Done()`.
   - Format event JSON membawa payload yang cukup untuk menggerakkan skor *Sticky Pinned Bar* dan animasi otomatis **2D Live Match Tracker**.
2. **VIP Smart WA Alerts (`internal/alerts`):**
   - CRUD endpoints (wajib dibungkus `RequireVIP` middleware): `GET/POST/PATCH/DELETE /api/v1/vip/wa-alerts`, plus `POST /api/v1/vip/wa-alerts/test`.
   - Event Consumer: subscribe ke `eventbus`, evaluasi rule aktif (`GOAL_OR_RED`, `DRAW_MIN_75`, `KICKOFF_15M`), hormati **Quiet Hours (default 01:00–05:00 WIB)**, cek Redis dedup key (`wa:sent:{ruleId}:{matchId}:{eventKey}`, TTL 24 jam).
   - Kirim HTTP POST ke WAHA hosted eksternal memakai `WAHA_BASE_URL`, `WAHA_API_KEY`, dan `WAHA_SESSION` (`POST {WAHA_BASE_URL}/api/sendText`).

## Acceptance Criteria & Verification
- Unit test SSE Hub (subscribe, fan-out, disconnect cleanup) dan WA Alert Rule Engine (Quiet Hours WIB, Redis dedup, mock HTTP server WAHA) lulus via `go test ./internal/realtime/... ./internal/alerts/...`.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-03-go-realtime-alerts.md`. Implementasikan `internal/realtime` (SSE Hub) dan `internal/alerts` (VIP WA Rule Engine ke WAHA eksternal). Batasi edit hanya pada Owned Files.
