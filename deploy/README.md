# Scoreboard production deployment

The [release workflow](../.github/workflows/release.yml) publishes the API
and web images to GitHub Container Registry. On pushes to `main`, a
GitHub-hosted runner joins the tailnet using OIDC and connects to the
deployment host over SSH. The host pulls both images for the same commit,
starts the Compose stack, and checks the API and web endpoints.

PostgreSQL and Redis keep their data in the `pitchpulse-prod_*` named
volumes. Install the Compose, schema, and broadcasts files in
`/opt/pitchpulse` as root when their contents change. Keep production
settings in `/opt/pitchpulse/deploy/.env` on the host.

Tailscale Serve forwards HTTPS port 8453 to the web container's loopback port.
The web server forwards API and health requests. For hosts that cannot reach
ESPN directly, set `ESPN_PROXY_URL` to an [egress proxy](egress/README.md).

## Configure the hosted deploy job

The job uses the `scoreboard-production` GitHub environment. Restrict the
environment to the `main` branch. Set the environment variables `TS_CLIENT_ID`
and `TS_AUDIENCE`, and the environment secrets `DEPLOY_HOST`, `DEPLOY_SSH_KEY`,
and `DEPLOY_KNOWN_HOSTS`. Bind the Tailscale federated identity to the repo's
OIDC subject and environment. Grant `tag:scoreboard-ci` access only to the
deployment host's SSH port. See the
[Tailscale GitHub Action guide](https://tailscale.com/docs/integrations/github/github-action?tab=federated+oidc+identity).

Install `scoreboard-ssh-deploy` under `/usr/local/sbin` as root. Authorize the
dedicated deploy key for the `scoreboard-deploy` account with `restrict`, a
tailnet source restriction, and a forced command that runs
`sudo -n /usr/local/sbin/scoreboard-ssh-deploy`. Limit sudo to that command
with no arguments. The command receives the validated image tag and temporary
GHCR credentials over stdin. Install `pitchpulse-deploy` alongside it as
root. Docker registry credentials are stored in a temporary directory for
the duration of each deployment.

Set the repository variable `SCOREBOARD_DEPLOY_TRANSPORT=tailscale` to route
the next main release through the hosted deploy job. Verify the release job,
deployed image tags, and service health. Set the repository variable `GHCR_IMAGE_REPOSITORY` if
the image package names need to stay stable across a repository rename.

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
