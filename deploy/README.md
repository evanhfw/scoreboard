# Scoreboard deployment

The [release workflow](../.github/workflows/release.yml) publishes the API
and web images to GitHub Container Registry. On pushes to `main`, a
GitHub-hosted runner joins the tailnet using OIDC and connects to the
deployment host over SSH. The host pulls both images into staging, starts
the stack, and checks the API and web endpoints. Tags only publish images.

## Staging and promotion on the Jakarta VPS

Use separate root-owned trees under /opt/scoreboard-staging and /opt/scoreboard.
Each needs deploy/docker-compose.yml, deploy/docker-compose.sumo.yml,
deploy/.env, db/schema.sql and config/broadcasts.json. Also install
deploy/docker-compose.staging.yml in the staging tree. Generate separate
database passwords and session secrets. Configure staging APP_URL as
https://scoreboard-staging.evanhfw.my.id and leave outbound credentials empty
until test accounts are available. Use the staging Caddy snippet with
STAGING_PASSWORD_HASH replaced by the output of caddy hash-password.
Staging uses loopback ports 8454 and 18081, production uses 8453 and 18080.

Install services/api/db/migrations/0003_followed_leagues.sql as
/opt/scoreboard/db/0003_followed_leagues.sql on the host. Apply it to
scoreboard_staging as scoreboard_staging before the first staging rollout.
Manual promotion applies this idempotent migration to production in a
transaction after verifying both staged images and before restarting services.

After testing staging, run Actions → release → Run workflow on main with
production_sha set to the complete staged commit SHA. The host checks the
last successful staging tag and both running image IDs before using local
images. A newer staging deployment supersedes the previous candidate.
Both jobs share the existing scoreboard-production SSH and OIDC identity.
The manual trigger controls timing. Anyone able to dispatch this workflow
on main can promote the staged version. Install both host scripts together
before merging the workflow. Legacy pushes will also go to staging.

Both stacks share the `pg-shared` PostgreSQL instance on `sumo-jkt`
(`/home/ubuntu/docker/pg-shared`, Docker network `pg-shared-net`, tailnet
endpoint `100.105.109.12:5433`). App containers connect to `pg-shared:5432`.
Databases: `scoreboard` owned by login `scoreboard` (production) and
`scoreboard_staging` owned by login `scoreboard_staging` (staging, connection
limit 16). Both logins are non-superuser. Staging uses `POSTGRES_PASSWORD`
from `/opt/scoreboard-staging/deploy/.env` for `scoreboard_staging`.

Install the Compose, schema, and broadcasts files under `/opt/scoreboard` and
`/opt/scoreboard-staging` as root when their contents change. Keep production
settings in `/opt/scoreboard/deploy/.env` and staging settings in
`/opt/scoreboard-staging/deploy/.env` on the host. PostgreSQL backups live in
`/home/ubuntu/backups/pg-shared/` on `sumo-jkt` (see
`hosts/sumo-jkt/pg-shared/README.md`).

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
GHCR credentials over stdin. Install `scoreboard-deploy` alongside it as
root. Docker registry credentials are stored in a temporary directory for
the duration of each deployment.

Set the repository variable `SCOREBOARD_DEPLOY_TRANSPORT=tailscale` to route
the next main release through the hosted deploy job. Verify the release job,
deployed image tags, and service health. Set the repository variable `GHCR_IMAGE_REPOSITORY` if
the image package names need to stay stable across a repository rename.

## Upgrade the shared PostgreSQL schema

The API migrations live in `services/api/db/migrations/` and are applied
against `pg-shared` on `sumo-jkt`. Before applying a schema change, take a
logical backup (`hosts/sumo-jkt/pg-shared/backup/nightly.sh` or a manual
`pg_dump`). Production promotion runs the additive migration from
`db/0003_followed_leagues.sql` inside the manual production gate:

```sh
docker exec -i pg-shared psql -U scoreboard -d scoreboard -X -1 -v ON_ERROR_STOP=1 -f - \
  < db/0003_followed_leagues.sql
```

The schema adds `matches.revision` and `wa_alert_outbox` and can be reapplied.
A crashed worker's job becomes eligible again after one minute. If delivery
succeeded before the crash, duplicate prevention depends on the gateway
honoring the same `Idempotency-Key` on retry.
