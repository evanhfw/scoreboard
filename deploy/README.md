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
