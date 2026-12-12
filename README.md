# PitchPulse

Football superapp: live scores, standings, analytics, and AI match briefings in one screen. Built for Indonesian fans (WIB), with spoiler-free mode and a unified command bar.

## Stack

- **API** — Go 1.27 modular monolith (`services/api`): chi, pgx, sqlc, Redis, openai-go v3. Modules: auth, users, ingestion, matches, analytics, realtime (SSE), alerts (WAHA), AI.
- **Web** — Next.js 16 App Router, React 19, Tailwind v4, shadcn/ui, TanStack Query, Recharts, Three.js + GSAP on the landing page (`apps/web`).
- **Data** — Postgres 16 (schema in `db/`), Redis 7.
- **Ingress** — one reverse proxy. Locally/dev the Next server rewrites `/api/*`; on a VPS a single host Caddy routes to the API and web containers.

## Quickstart

```sh
cp .env.example .env          # set SESSION_SECRET / POSTGRES_PASSWORD
docker compose up -d --build
open http://localhost:13000
```

`docker compose` starts Postgres, Redis, API, and web. The API applies the schema only on a fresh Postgres volume. Health: `curl localhost:13000/healthz`.

Environment variables live in `.env` (root, dev) and `deploy/.env` (production). Never commit either file.

## Tests

```sh
# Go: 58 unit tests
cd services/api && go vet ./... && go test -race ./...

# Web: types + production build
cd apps/web && pnpm install --frozen-lockfile && pnpm typecheck && pnpm build

# End-to-end smoke against a running stack
./scripts/smoke_test.sh            # BASE_URL defaults to http://localhost:13000
```

Integration tests use `TEST_DATABASE_URL` and a preloaded schema:

```sh
cd services/api && TEST_DATABASE_URL=postgres://user:pass@localhost:5432/pitchpulse_test?sslmode=disable go test -tags=integration ./...
```

CI (`.github/workflows/ci.yml`) runs vet/tests/build, web typecheck/build, compose validation, integration tests, and the Playwright spec.

## Deploy

- **Tailnet / home server** — `deploy/README.md`: prebuilt images, loopback port, TLS and tailnet-only access from `tailscale serve`.
- **VPS with an existing Caddy** — `deploy/vps/README.md`: publish API/web on loopback and let the host Caddy do path routing. One edge proxy only.

## Layout

```
apps/web            Next.js app (marketing, auth, dashboard)
services/api        Go API (cmd/api + internal modules)
db/schema.sql       Postgres schema (source of truth for sqlc)
config/broadcasts.json  League + broadcaster mapping for ingestion
deploy/             production compose for tailnet and VPS
scripts/            smoke test
```

Data providers: ESPN public scoreboard/summary APIs. Optional WAHA for VIP WhatsApp alerts and an OpenAI-compatible endpoint for AI summaries; both stay disabled until configured.

## License

MIT — see `LICENSE`.
