# Football Live Scores and Match Briefings

Follow live football scores, league standings, and match analytics in one dashboard. Kickoff times use Western Indonesian Time (WIB), and spoiler-free mode lets you reveal results when you're ready.

- Follow live matches and get score updates through server-sent events.
- See broadcast information for supported leagues.
- Enable AI match briefings with an OpenAI-compatible endpoint or VIP WhatsApp alerts with WAHA.

## Run locally

You'll need Docker with Compose. Copy the example environment file and set `SESSION_SECRET` and `POSTGRES_PASSWORD` before starting:

```sh
cp .env.example .env
docker compose up -d --build
curl -fsS http://localhost:13000/healthz
```

Open [the local dashboard](http://localhost:13000). Compose starts the web app, API, Postgres, and Redis. Postgres loads the schema when it initializes a fresh data volume. Keep both the local `.env` and production `deploy/.env` out of Git.

## Repository layout

| Path | Contents |
| --- | --- |
| [apps/web](apps/web) | Next.js dashboard, landing page, and sign-in flows |
| [services/api](services/api) | Go API, ESPN ingestion, analytics, live updates, alerts, and AI |
| [db/schema.sql](db/schema.sql) | Postgres schema used by the app and sqlc |
| [config/broadcasts.json](config/broadcasts.json) | League and broadcaster mappings |
| [docs/openapi.yaml](docs/openapi.yaml) | OpenAPI specification |
| [deploy](deploy) | Production Compose files and deployment instructions |

## Run checks

From the repository root:

```sh
(cd services/api && go vet ./... && go test -race ./...)
(cd apps/web && pnpm install --frozen-lockfile && pnpm typecheck && pnpm build)
./scripts/smoke_test.sh
```

The smoke script uses the running local stack by default. The [CI workflow](.github/workflows/ci.yml) also checks Compose, runs the Postgres integration suite, and runs Playwright smoke tests.

## Deployment

On pushes to `main`, the [release workflow](.github/workflows/release.yml) builds and publishes the web and API images to GitHub Container Registry. The production runner on `sumo-jkt` pulls the matching images. Tailscale Serve provides HTTPS to tailnet clients, and the API uses the ESPN proxy on Armbian.

See the [production runbook](deploy/README.md) for host configuration and database upgrades, or the [Caddy guide](deploy/vps/README.md) for a VPS with an existing reverse proxy.

## License

[MIT](LICENSE)
