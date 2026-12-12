# PitchPulse on a VPS with an existing Caddy

The VPS already terminates TLS and routes every other service, so run **no
Caddy container** here. One edge proxy only.

```sh
git clone <repo> && cd <repo>
cp deploy/.env.example deploy/.env   # POSTGRES_PASSWORD, SESSION_SECRET, APP_URL
docker compose -f deploy/docker-compose.yml -f deploy/vps/docker-compose.yml up -d
```

That publishes:

- web `127.0.0.1:13000`
- api `127.0.0.1:18080`

Add `deploy/vps/Caddyfile.snippet` to the host Caddyfile (change the hostname),
then `sudo systemctl reload caddy`.

## Caveats

- Some VPS IP ranges get HTTP 403 from `site.api.espn.com` (verified on jkt).
  Live ingestion then stays empty; route egress via a residential host or keep
  the ingestion worker there.
- Images are built from this repo (`docker compose build api web` before `up`,
  or pull from a registry if you add one).
- `.env` stays out of git. `APP_URL` must match the public hostname so OAuth
  redirects and cookies are correct.
