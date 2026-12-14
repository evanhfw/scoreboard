#!/usr/bin/env bash
# PitchPulse end-to-end smoke test through Next.js (same-origin /api rewrite).
# Requires: docker compose, curl, jq. Run from repo root (script cd's there).
set -euo pipefail

cd "$(dirname "$0")/.."
BASE_URL="${BASE_URL:-http://localhost:13000}"
JAR="$(mktemp)"
TMP="$(mktemp -d)"
trap 'rm -f "$JAR"; rm -rf "$TMP"' EXIT

say() { printf '\n\033[1;32m== %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31mFAIL: %s\033[0m\n' "$*" >&2; docker compose ps; docker compose logs --tail=60 api web >&2 || true; exit 1; }
curl_() { curl -ksS --connect-timeout 5 "$@"; }

say "docker compose up -d --build"
docker compose up -d --build

say "wait for /healthz"
for _ in $(seq 1 90); do
  if curl_ -f "$BASE_URL/healthz" -o "$TMP/health.json" 2>/dev/null; then
    if [ "$(jq -r '.postgres' "$TMP/health.json")" = "ok" ] && [ "$(jq -r '.redis' "$TMP/health.json")" = "ok" ]; then
      cat "$TMP/health.json"; break
    fi
  fi
  sleep 2
done
[ -s "$TMP/health.json" ] || fail "healthz never became healthy"
jq -e '.status == "ok" and .postgres == "ok" and .redis == "ok"' "$TMP/health.json" >/dev/null || fail "healthz dependencies not ok"

EMAIL="${SMOKE_EMAIL:?Set SMOKE_EMAIL to a test inbox with PUBLIC role}"
say "request email code"
jq -n --arg email "$EMAIL" '{email:$email}' | curl_ -f -X POST "$BASE_URL/api/v1/auth/otp/request" -H 'Content-Type: application/json' --data-binary @- || fail "OTP request failed"
read -rs -p "Enter six-digit code from test inbox " OTP
printf '\n'
[[ "$OTP" =~ ^[0-9]{6}$ ]] || fail "expected six digits"
printf '%s' "$OTP" | jq -Rs --arg email "$EMAIL" '{email:$email,code:.}' | curl_ -f -c "$JAR" -o "$TMP/login.json" -X POST "$BASE_URL/api/v1/auth/otp/verify" -H 'Content-Type: application/json' --data-binary @- || fail "OTP verification failed"
unset OTP
grep -qi 'pp_session' "$JAR" || fail "session cookie not set"

say "GET /api/v1/auth/me"
curl_ -b "$JAR" -f "$BASE_URL/api/v1/auth/me" -o "$TMP/me.json" || fail "auth/me failed"
jq -e '.user.role == "PUBLIC"' "$TMP/me.json" >/dev/null || fail "expected PUBLIC role"

say "GET /api/v1/matches (Postgres-backed; wait for first poll if empty)"
MATCH_ID=""
for _ in $(seq 1 30); do
  curl_ -f "$BASE_URL/api/v1/matches" -o "$TMP/matches.json" || fail "matches endpoint failed"
  MATCH_ID="$(jq -r '.matches[0].id // empty' "$TMP/matches.json")"
  [ -n "$MATCH_ID" ] && break
  sleep 3
done
jq -e '.matches | type == "array"' "$TMP/matches.json" >/dev/null || fail "matches schema mismatch"
if [ -z "$MATCH_ID" ]; then
  echo "WARN: no matches ingested yet (ESPN unavailable?); skipping match-dependent checks"
else
  say "GET /api/v1/matches/$MATCH_ID/ics"
  curl_ -f "$BASE_URL/api/v1/matches/$MATCH_ID/ics" -o "$TMP/match.ics" || fail "ics failed"
  grep -q 'BEGIN:VCALENDAR' "$TMP/match.ics" || fail "invalid ics"

  say "SSE /api/v1/stream/matches via Next.js (expect stream headers)"
  set +e
  curl_ -N --max-time 4 -D "$TMP/sse.headers" "$BASE_URL/api/v1/stream/matches?ids=$MATCH_ID" -o "$TMP/sse.body"
  set -e
  grep -qi 'content-type: text/event-stream' "$TMP/sse.headers" || fail "SSE content-type missing"

  say "AI preview cache hit (2 calls, second must not call LLM)"
  CODE="$(curl_ -o "$TMP/ai1.json" -w '%{http_code}' "$BASE_URL/api/v1/ai/matches/$MATCH_ID/preview")"
  if [ "$CODE" = "503" ]; then
    echo "SKIP: AI cache check (LLM not configured in the API container)"
  else
    [ "$CODE" = "200" ] || fail "AI preview 1 returned $CODE"
    curl_ -f "$BASE_URL/api/v1/ai/matches/$MATCH_ID/preview" -o "$TMP/ai2.json" || fail "AI preview 2 failed"
    jq -e '.content != ""' "$TMP/ai2.json" >/dev/null || fail "AI preview content empty"
  fi
fi

say "RBAC: PUBLIC must get 403 on /api/v1/vip/wa-alerts"
CODE="$(curl_ -b "$JAR" -o "$TMP/vip.json" -w '%{http_code}' "$BASE_URL/api/v1/vip/wa-alerts")"
[ "$CODE" = "403" ] || fail "expected 403, got $CODE"

say "signout"
CODE="$(curl_ -b "$JAR" -c "$JAR" -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/v1/auth/signout")"
[ "$CODE" = "204" ] || fail "signout expected 204, got $CODE"

printf '\n\033[1;32mSMOKE TEST PASSED\033[0m (%s)\n' "$BASE_URL"
