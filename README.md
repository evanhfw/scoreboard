# Scoreboard

Scoreboard is a self-hosted football dashboard for live scores, fixtures, standings, and match stats. Kickoffs follow your device’s time zone, and spoiler-free mode lets you choose when to reveal final scores.

![Scoreboard landing page showing a simulated Arsenal–Liverpool match, goal replay, and attacking momentum chart](docs/scoreboard-preview.webp)

*The landing page includes an interactive match demo with simulated data. Select **Try demo** after starting the app.*

## Features

- **Matchday overview** — Follow teams, find kickoff times and broadcast listings, and check lineups and stats where available.
- **Live wall** — Follow multiple matches as scores update through server-sent events.
- **Spoiler-free mode** — Hide finished scores until you choose to reveal them.
- **Optional integrations** — Connect an OpenAI-compatible endpoint for match briefings and WAHA for WhatsApp alerts.

## Quick start

Install Docker with Compose. From the repository root, copy the example environment file:

```sh
cp .env.example .env
```

In `.env`, set a strong `POSTGRES_PASSWORD` and use the output of `openssl rand -hex 32` as `SESSION_SECRET`. For sign-in over plain HTTP during local development, set `COOKIE_SECURE=false`. Use secure cookies for an HTTPS deployment.

```sh
docker compose up -d --build
curl -fsS http://localhost:13000/healthz
```

Open [http://localhost:13000](http://localhost:13000). Compose runs the Next.js web app, Go API, PostgreSQL, and Redis. PostgreSQL initializes the schema on the first start with a fresh volume. The first match data appears after the API finishes polling ESPN.

## Architecture

| Component | Role |
| --- | --- |
| [Web](apps/web) | Next.js interface for browsing fixtures, viewing match stats, and managing preferences |
| [API](services/api) | Go API for accounts, ESPN ingestion, analytics, live updates, AI, and alerts |
| [PostgreSQL](db/schema.sql) | Persistent match and account data |
| Redis | Caching and realtime coordination |

The web server forwards API requests from the same origin. The API ingests football data from ESPN and loads broadcaster mappings from [the broadcast configuration](config/broadcasts.json). See the [OpenAPI specification](docs/openapi.yaml) for endpoint details.

## Development checks

Run these commands from the repository root. Use the Go version in [go.mod](services/api/go.mod) and the pnpm version in [package.json](apps/web/package.json).

```sh
(cd services/api && go vet ./... && go test -race ./...)
(cd apps/web && pnpm install --frozen-lockfile && pnpm typecheck && pnpm build)
```

The [CI workflow](.github/workflows/ci.yml) also runs PostgreSQL integration tests, validates Compose files, and runs Playwright against the full stack.

## Deployment

The [release workflow](.github/workflows/release.yml) publishes web and API images to GitHub Container Registry. The production deploy job runs on a GitHub-hosted runner, connects over Tailscale, and tells the deployment host to pull both images for the same commit. The host runs the prebuilt images with Docker Compose.

See the [production runbook](deploy/README.md) for host configuration and database upgrades, or the [Caddy guide](deploy/vps/README.md) for a VPS with an existing reverse proxy.

## License

[MIT](LICENSE)
