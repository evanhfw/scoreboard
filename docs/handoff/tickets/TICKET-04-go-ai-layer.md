# TICKET-04: AI Layer (OpenAI-Compatible Custom Endpoint, O(1) Cache & Copilot SSE) [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-01, 02, 03, 05, 06)
- **Blocked By:** TICKET-00

## Owned Files
- `services/api/internal/ai/*`
- `services/api/db/queries/ai.sql`

## Scope & Requirements
1. **LLM Client (`internal/ai/client.go`):**
   - Gunakan `github.com/openai/openai-go` dengan `option.WithBaseURL(cfg.LLMBaseURL)` dan `option.WithAPIKey(cfg.LLMAPIKey)`.
   - Gunakan pola **Deterministic Context Injection** (ambil data dari Postgres/Redis → suntik ke prompt → 1x call LLM) + defensive JSON extractor (tahan terhadap markdown code fence) agar 100% portable di semua endpoint OpenAI-compatible.
2. **4 Endpoint Cached Summaries — Skala O(1) terhadap Jumlah User:**
   - `GET /api/v1/ai/matches/{id}/preview` → cache key `preview:{matchId}` (1x per laga).
   - `GET /api/v1/ai/matches/{id}/catchup` → cache key `catchup:{matchId}:{home}-{away}:{minBucket10}`.
   - `GET /api/v1/ai/matches/{id}/recap` → cache key `recap:{matchId}` (permanen setelah FT).
   - `GET /api/v1/ai/daily-brief` → generate/cache per `brief:{teamId}:{YYYY-MM-DD}` lalu gabungkan secara deterministik berdasarkan `user_favorite_teams` user (bukan per `user_id`!).
   - Bungkus keempatnya dengan `singleflight` agar tidak terjadi *thundering herd* ke endpoint LLM.
3. **1 Endpoint Ephemeral Stream — Unified `⌘K` Copilot:**
   - `POST /api/v1/ai/copilot/stream` (SSE token stream, **tidak disimpan ke DB**).
   - Pasang per-user daily rate limit di Redis (`AI_COPILOT_DAILY_LIMIT_PUBLIC` / `VIP`).

## Acceptance Criteria & Verification
- Unit test untuk cache hit/miss, `singleflight`, daily brief team-level aggregation, defensive JSON parsing, dan Redis rate limiter menggunakan mock OpenAI HTTP server (`go test ./internal/ai/...`).

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-04-go-ai-layer.md`. Implementasikan `internal/ai` memakai `openai-go` custom BaseURL dengan 4 shared-cache summaries (O(1) thd user) dan 1 ephemeral SSE Copilot. Batasi edit hanya pada Owned Files.
