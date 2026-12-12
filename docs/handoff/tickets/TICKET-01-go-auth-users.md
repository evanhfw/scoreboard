# TICKET-01: Go Full Auth (Cookie/OAuth/RBAC) & User Personalization [WAVE 1 — PARALLEL]

- **Wave:** Wave 1 (Paralel dengan TICKET-02..06)
- **Blocked By:** TICKET-00

## Owned Files
- `services/api/internal/auth/*`
- `services/api/internal/users/*`
- `services/api/db/queries/auth.sql`
- `services/api/db/queries/users.sql`

## Scope & Requirements
1. **Full Auth di Go (`internal/auth`):**
   - `POST /api/v1/auth/signup` (email, password di-hash `argon2id`, name, optional `favorite_team_ids`).
   - `POST /api/v1/auth/signin` & `POST /api/v1/auth/signout`.
   - `GET /api/v1/auth/oauth/{provider}` & `/callback` (Google & GitHub via `golang.org/x/oauth2`).
   - `GET /api/v1/auth/me` (mengembalikan user + `role: PUBLIC|VIP` + `spoiler_free_default`).
   - Session disimpan di tabel `sessions` + cache Redis, dikirim via **HttpOnly, SameSite=Lax, Secure Cookie** (`pp_session`).
   - Ekspor middleware `RequireAuth`, `OptionalAuth`, dan `RequireVIP` (return `403` jika bukan `VIP`).
2. **User Personalization (`internal/users`):**
   - `GET / PUT /api/v1/me/favorites` (`user_favorite_teams`).
   - `GET / POST / DELETE /api/v1/me/pins/{matchId}` (`user_pinned_matches`).
   - `PATCH /api/v1/me/preferences` (`spoiler_free_default`).
3. Ekspor `RegisterRoutes(r chi.Router)` pada kedua modul.

## Acceptance Criteria & Verification
- Unit test `go test ./internal/auth/... ./internal/users/...` lulus (termasuk test `argon2id`, session cookie, dan `RequireVIP` middleware).
- Tidak menyentuh file di luar `Owned Files`.

## Copy-Paste Prompt untuk Sub-Agent
> Baca `docs/handoff/ARCHITECTURE.md` dan `docs/handoff/tickets/TICKET-01-go-auth-users.md`. Implementasikan modul `internal/auth` dan `internal/users` lengkap dengan query `sqlc` dan unit test. Batasi edit hanya pada Owned Files di tiket ini.
