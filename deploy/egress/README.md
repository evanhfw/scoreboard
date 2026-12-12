# ESPN egress proxy

Some VPS ranges (verified on one datacenter VPS) receive HTTP 403 from
`site.api.espn.com`. Run this proxy on a host ESPN accepts (e.g. a residential
connection) and point the API at it:

```sh
cd deploy/egress
cp .env.example .env          # EGRESS_BIND_IP = tailnet IP of this host
docker compose up -d
```

Verify from the blocked host:

```sh
curl -x http://100.64.0.1:3128 \
  'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard'
```

Then set on the API host and recreate the API:

```sh
ESPN_PROXY_URL=http://100.64.0.1:3128
```

The proxy only allows `100.64.0.0/10` and binds to the given interface, so it is
not reachable from the public internet. Rotate/stop it if the tailnet is shared.
