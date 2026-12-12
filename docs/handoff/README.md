# PitchPulse — Parallel Sub-Agent Handoff Pack

Paket handoff ini dirancang khusus untuk eksekusi **coding agent paralel** (Claude Code, OpenCode, Cursor, Windsurf, Hermes, dll.) dengan risiko *merge conflict* minimal.

## Best Practice Eksekusi (Wave-Based Execution DAG)

Jangan jalankan semua tiket sekaligus dari nol. Gunakan pola **Contract-First + Parallel Waves**:

| Wave | Tiket | Mode | Fokus |
| :--- | :--- | :--- | :--- |
| **Wave 0** | `TICKET-00-foundation.md` | **Sequential (Wajib Duluan)** | Struktur monorepo, `docker-compose.yml`, `Caddyfile`, `db/schema.sql`, `sqlc`, `openapi.yaml`, dan kontrak `EventBus` internal Go. |
| **Wave 1** | `TICKET-01` s/d `TICKET-06` | **6 Sub-Agent Paralel** | Setiap tiket punya kepemilikan folder yang terpisah total (zero file overlap). |
| **Wave 2** | `TICKET-07-integration-e2e.md` | **Sequential (Penutup)** | Wiring akhir `cmd/api/main.go`, E2E SSE via Caddy, verifikasi PWA, dan smoke test full stack. |

## Isi Paket Handoff

- `ARCHITECTURE.md` — Single source of truth: Go Modular Monolith, Next.js App Router, AI Layer (O(1) shared cache), DB-first sync, dan design tokens.
- `docker-compose.yml` — Postgres 16, Redis 7, Go API, Next.js Web, dan Caddy (**tanpa WAHA**; mengarah ke WAHA self-hosted eksternal via env).
- `Caddyfile` — Same-origin routing + `flush_interval -1` khusus SSE.
- `.env.example` — Template lengkap environment variables.
- `db/schema.sql` — Skema PostgreSQL siap migrasi (`goose`/`golang-migrate`) + siap untuk `sqlc`.
- `config/broadcasts.json` — Mapping channel TV lokal Indonesia per liga.
- `prototypes/` — Acuan visual & UX interaktif (`pitchpulse_landing.html` dan `pitchpulse_prototype.html`).
- `tickets/` — 8 tiket mandiri (`TICKET-00` sampai `TICKET-07`) lengkap dengan **Owned Files**, **Acceptance Criteria**, **Verification Commands**, dan **Copy-Paste Prompt**.

## Cara Menjalankan di Repo Baru

1. Ekstrak folder `pitchpulse-handoff/` ke dalam `/docs/handoff/` di repo proyekmu.
2. Jalankan **TICKET-00** dulu dengan satu agent, lalu pastikan `docker compose config`, `sqlc generate`, dan `go build ./...` lulus.
3. Setelah Wave 0 selesai dan ter-commit, jalankan **TICKET-01 sampai TICKET-06 secara paralel** (tiap sub-agent cukup membaca `ARCHITECTURE.md` + 1 file tiket miliknya).
4. Setelah Wave 1 selesai, jalankan **TICKET-07** untuk integrasi akhir dan pengujian end-to-end.
