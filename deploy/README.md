# PitchPulse production deployment

The [release workflow](../.github/workflows/release.yml) publishes API and web
images to GHCR. After both images publish for a commit on `main`, the dedicated
`pitchpulse-sumo-jkt` runner pulls the matching full-SHA tags and restarts the
production stack. Postgres and Redis use the `pitchpulse-prod_*` named volumes.

The runner invokes `/usr/local/sbin/pitchpulse-deploy` using sudo. The script
uses the job token for GHCR and keeps its Docker credentials in a temporary
directory. Install the helper and the Compose, schema, and broadcasts files in
`/opt/pitchpulse` as root when their contents change. Host secrets live in
`/opt/pitchpulse/deploy/.env`.

Tailscale Serve forwards HTTPS port 8453 to the web container's loopback port.
The web server also forwards API and health requests. The ESPN proxy runs as
`rondo-espn.service` on Armbian with Tinyproxy bound to its tailnet IP and an
allowlist for sumo-jkt. The API uses it through `ESPN_PROXY_URL`.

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
