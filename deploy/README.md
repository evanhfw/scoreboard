# PitchPulse — tailnet deploy

Runs the stock images already built on this host; TLS and tailnet-only access
come from `tailscale serve`, so no host ports 80/443 and no DNS change.

```sh
cd deploy
cp .env.example .env   # fill POSTGRES_PASSWORD + SESSION_SECRET
docker compose up -d
tailscale serve --bg --https=8453 http://127.0.0.1:8453
```

Open `https://<host>.<tailnet>.ts.net:8453` (your tailnet name). Only tailnet
clients can connect.

Update after rebuilding images:

```sh
docker compose up -d --force-recreate api web
```

Notes:
- Images are local (`football-superapps-api/web:latest`), built from the repo root.
- LLM/OAuth/WAHA stay disabled until their env vars are set; AI endpoints answer 503.
- Data lives in the `pitchpulse-prod_*` named volumes.

## Upgrade an existing PostgreSQL volume

The init script runs only on an empty volume. Before starting the updated API,
back up the database and apply the schema from the deploy directory. Stop old
API replicas first so they cannot pick up jobs leased by the new worker.

```sh
docker compose stop api
docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' < ../db/schema.sql &&
  docker compose up -d api
```

The schema adds `matches.revision` and `wa_alert_outbox` and can be reapplied.
A crashed worker's job becomes eligible again after one minute. If delivery
succeeded before the crash, duplicate prevention depends on the gateway
honoring the same `Idempotency-Key` on retry.
