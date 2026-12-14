# PitchPulse on a VPS with an existing Caddy

The VPS already terminates TLS and routes every other service, so run **no
Caddy container** here. One edge proxy only.

```sh
git clone <repo> && cd <repo>
cp deploy/.env.example deploy/.env   # POSTGRES_PASSWORD, SESSION_SECRET, APP_URL
docker compose -f deploy/docker-compose.yml -f deploy/vps/docker-compose.yml pull
docker compose -f deploy/docker-compose.yml -f deploy/vps/docker-compose.yml up -d --no-build
```

That publishes:

- web `127.0.0.1:13000`
- api `127.0.0.1:18080`

Add `deploy/vps/Caddyfile.snippet` to the host Caddyfile (change the hostname),
then `sudo systemctl reload caddy`.

## Caveats

- Some VPS IP ranges get HTTP 403 from `site.api.espn.com` (verified on one
  datacenter VPS).
  Live ingestion then stays empty; route egress via a residential host or keep
  the ingestion worker there.
- The release workflow publishes API and web images to GHCR. Log in with
  package read access before pulling private images.
- `.env` stays out of git. `APP_URL` must match the public hostname so OAuth
  redirects and cookies are correct.

## ESPN returns 403 on some VPS ranges

Run the egress proxy on a residential/tailnet host ESPN accepts:

```sh
cd deploy/egress && cp .env.example .env   # EGRESS_BIND_IP = tailnet IP
docker compose up -d
```

Then set `ESPN_PROXY_URL=http://<host-tailnet-ip>:3128` in `deploy/.env` on the
VPS and recreate the API. Verified: blocked VPS → proxy host → ESPN returns 200.
