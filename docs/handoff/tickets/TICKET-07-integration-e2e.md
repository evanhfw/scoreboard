# TICKET-07: Modular Monolith Wiring, PWA & End-to-End Verification [WAVE 2 — SEQUENTIAL]

- **Wave:** Wave 2 (Jalankan setelah TICKET-01 s/d TICKET-06 selesai dan ter-merge)
- **Blocked By:** TICKET-01, TICKET-02, TICKET-03, TICKET-04, TICKET-05, TICKET-06

## Owned Files
- `services/api/cmd/api/main.go`
- `apps/web/public/manifest.json` & PWA icons/metadata
- `scripts/smoke_test.sh`

## Scope & Requirements
1. **Wiring `cmd/api/main.go`:**
   - Hubungkan semua modul (`auth`, `users`, `ingestion`, `matches`, `analytics`, `realtime`, `alerts`, `ai`) ke satu `chi.Router` dengan graceful shutdown (`signal.NotifyContext`).
   - Pastikan middleware `Timeout` **tidak** dipasang pada route `/api/v1/stream/*` dan `/api/v1/ai/copilot/stream`.
   - Start background goroutines: Adaptive ESPN Poller (`ingestion`) + SSE Hub (`realtime`) + VIP WA Alert Consumer (`alerts`).
2. **PWA Setup:** Tambahkan `manifest.json` + metadata Next.js agar PitchPulse bisa di-install ke Home Screen HP.
3. **End-to-End Verification Script (`scripts/smoke_test.sh`):**
   - Jalankan `docker compose up -d --build`.
   - Verifikasi: `/healthz`, signup/signin cookie, `GET /api/v1/matches` (membaca dari Postgres), `GET /api/v1/matches/{id}/ics`, SSE stream via Caddy (`curl -N` tanpa buffering), AI Preview cache hit pada call ke-2, dan RBAC `403` pada `/api/v1/vip/wa-alerts` untuk user `PUBLIC`.

## Acceptance Criteria & Verification
- Seluruh `go test ./...`, `pnpm build`, dan `scripts/smoke_test.sh` lulus hijau di dalam stack Docker Compose + Caddy.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-07-integration-e2e.md`. Lakukan wiring final seluruh modul Go di `cmd/api/main.go`, tambahkan konfigurasi PWA, dan verifikasi end-to-end seluruh flow lewat Docker Compose + Caddy.
