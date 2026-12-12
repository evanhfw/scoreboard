# TICKET-00: Monorepo Foundation, Contracts & Platform Core [WAVE 0 — SEQUENTIAL]

- **Wave:** Wave 0 (Jalankan pertama kali sebelum semua tiket Wave 1)
- **Blocked By:** None
- **Unblocks:** TICKET-01, TICKET-02, TICKET-03, TICKET-04, TICKET-05, TICKET-06

## Owned Files
- `docker-compose.yml`, `Caddyfile`, `.env.example`, `config/broadcasts.json`
- `services/api/go.mod`, `services/api/Dockerfile`, `services/api/sqlc.yaml`
- `services/api/db/migrations/0001_init.sql` (dari `docs/handoff/db/schema.sql`)
- `services/api/internal/platform/{config,db,redis,eventbus,logger,httpx}/*`
- `services/api/cmd/api/main.go` (minimal skeleton dengan `/healthz`)
- `apps/web/package.json`, `apps/web/Dockerfile`, `apps/web/src/components/ui/*` (shadcn/ui init + dark theme tokens), `apps/web/src/lib/{api,types}.ts`
- `docs/openapi.yaml` (kontrak REST & SSE API)

## Scope & Requirements
1. Inisialisasi monorepo `apps/web` (Next.js App Router + TypeScript + Tailwind + shadcn/ui dark theme `#0B0F17`, `#131A26`, `#10B981`, `#8B5CF6`) dan `services/api` (Go 1.23+ + `go-chi/chi/v5` + `pgx/v5` + `go-redis/v9` + `sqlc`).
2. Salin `docker-compose.yml`, `Caddyfile`, `.env.example`, `config/broadcasts.json`, dan `db/schema.sql` dari `docs/handoff/`.
3. Buat package `internal/platform/eventbus` berupa **typed in-process pub/sub** (Go channels + `sync.RWMutex`, non-blocking send dengan drop-on-full safety) untuk event `MatchEventOccurred` dan `MatchStateUpdated`.
4. Buat helper `internal/platform/httpx` (`WriteJSON`, `WriteError`, `DecodeJSON`) dan middleware logging `log/slog`.
5. Definisikan kontrak endpoint di `docs/openapi.yaml` dan tipe TypeScript dasar di `apps/web/src/lib/types.ts` agar Wave 1 backend & frontend langsung sinkron.

## Acceptance Criteria & Verification
- `docker compose config` valid tanpa error.
- `cd services/api && go test ./... && go build ./cmd/api` sukses.
- `cd apps/web && pnpm build` sukses.
- `GET /healthz` mengembalikan `200 OK` dengan status koneksi Postgres & Redis.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-00-foundation.md`. Implementasikan seluruh scope TICKET-00 di repo ini. Pastikan struktur folder, kontrak `internal/platform/eventbus`, `sqlc.yaml`, `docs/openapi.yaml`, dan setup shadcn/ui dark theme selesai dan lulus verifikasi build. Jangan kerjakan logika bisnis modul TICKET-01..06.
