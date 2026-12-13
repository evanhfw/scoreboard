# Rondo backend improvements

Reviewed against `8c3a17f`. These recommendations come from reading the Go services, SQL and dashboard queries. Performance targets and index changes need measurements on representative data. The examples below are proposed tests.

## 1. Keep live matches visible across midnight

**Priority 1 · User-facing correctness**

[Match routes](../services/api/internal/matches/routes.go) default an omitted date to today in the requested time zone. [ListMatches](../services/api/db/queries/matches/matches.sql) always filters by kickoff date. The [Live Wall query](../apps/web/src/components/dashboard/queries.ts) asks for live matches without specifying a date. A match that starts at 23:30 can disappear on refresh at 00:01. Separately, the [poller](../services/api/internal/ingestion/poller.go) uses the Jakarta kickoff day when choosing the live polling interval.

- Give undated `GET /api/v1/matches?status=LIVE` a dedicated query across kickoff dates. Preserve league filtering and keep the existing local calendar boundaries for explicitly dated requests. Document both cases in [OpenAPI](openapi.yaml).
- Keep polling while any tracked fixture is live. Include unfinished fixtures from the previous provider day and reconcile stale live records against the provider.
- **Acceptance test** — Freeze time at 00:01 in Jakarta and New York in separate runs. A game started 31 minutes ago appears once on the wall, stays on yesterday’s fixture list and leaves the wall at full time. Repeat on a daylight saving transition.

## 2. Publish only committed scores and events

**Priority 1 · Data consistency**

The [poller](../services/api/internal/ingestion/poller.go) logs failed writes and continues building the snapshot used for publication. It can also mark a finished match as summarised after a failed detail write. A user could receive a goal alert and then reload into a different score.

- Fetch provider data before opening a database transaction. Persist each match and its available details and events together. Advance the in-memory snapshot and final-summary marker only after commit. Retain the previous snapshot on write failure.
- Handle a provider summary timeout separately. A valid scoreboard update can still commit while the previous event history stays intact and the summary remains eligible for retry.
- **Acceptance test** — Inject failures at match, detail and event writes. Verify rollback, no premature publication and successful recovery on the next poll, including a finished fixture.

## 3. Prevent a stale refresh from undoing a goal

**Priority 1 · Live updates**

The [HTTP cache](../services/api/internal/matches/routes.go) holds responses for ten seconds. A cached response can arrive after a newer server-sent event (SSE). The [event bus](../services/api/internal/platform/eventbus/eventbus.go) and [SSE hub](../services/api/internal/realtime/hub.go) also drop messages when subscribers fall behind.

- Assign a monotonically increasing revision to each committed match update. Return it in list, detail and SSE payloads. Ignore lower revisions in the client, including late HTTP responses. A newer revision must be allowed to reduce a score after VAR.
- Invalidate the match detail cache after commit. Start with an uncached undated live list and measure database load. If a subscriber overflows, signal a resync or close the stream so the client reconnects and fetches current state.
- **Acceptance test** — Delay a 0–0 response until after a 1–0 event, then send a newer 0–0 correction. Only the correction may reverse the goal. Fill a subscriber buffer and verify recovery without reloading the page.

## 4. Make WhatsApp delivery recoverable

**Priority 2 · Notification reliability**

The [alert engine](../services/api/internal/alerts/engine.go) claims a Redis deduplication key before calling WAHA. A failed send is logged, and the claim can suppress another attempt.

- Add a PostgreSQL outbox written alongside committed match changes. Create delivery jobs with a unique key per rule, match and event. Persist attempt count, next attempt time, expiry and delivery status.
- Retry transient failures with bounded backoff and jitter. Stop retrying expired kickoff reminders. Record ambiguous timeouts separately because the provider may have accepted the message. Use provider idempotency keys if supported.
- **Acceptance test** — Use a fake WAHA server that returns 503 and then succeeds. Restart the worker between attempts. Verify one successful delivery, no duplicate job on replay and no retry for a permanent rejection.

## 5. Separate process health from service readiness

**Priority 2 · Operations**

[The API entry point](../services/api/cmd/api/main.go) returns HTTP 200 and top-level status `ok` even if a dependency ping fails. It also starts ingestion inside each API process.

- Keep a lightweight liveness endpoint. Add a readiness endpoint with bounded dependency checks and HTTP 503 when a required dependency is unavailable. Explicitly define which routes can run without Redis.
- Record last successful poll by league, poll duration, failed writes, dropped SSE messages and oldest pending alert age. Avoid user and match IDs as metric labels.
- Before adding replicas, run one active poller with failover and distribute committed events to every API instance. The current in-process bus only reaches local subscribers.
- **Acceptance test** — Disconnect PostgreSQL in a test environment. Readiness fails promptly, liveness remains healthy and readiness recovers after reconnection. With two API replicas, both streams receive the same committed update from one poll.

## 6. Measure fixture query costs before adding indexes

**Priority 3 · Performance**

[Fixture SQL](../services/api/db/queries/matches/matches.sql) counts home and away red cards in separate subqueries. Previous meetings search both team orders. [The schema](../db/schema.sql) already indexes match events by match ID and fixtures by kickoff, status and league plus kickoff.

- Capture `EXPLAIN (ANALYZE, BUFFERS)` on a representative test database for a busy day, the live list and a pair of teams with a long history. Compare warm and cold cache response times.
- Compare the current counts with a single filtered aggregate scoped to the selected fixtures. Evaluate a partial red-card index and a normalised team-pair index only if the plans justify them.
- **Acceptance test** — Compare result sets including zero-card fixtures, reversed home and away teams and tied kickoff times. Record p95 latency, rows scanned and ingestion write cost before accepting a change.

## Suggested delivery order

Ship the midnight fix independently. Add transaction failure tests before changing publication, then introduce revisions across the API and web client together. Land readiness checks before increasing replica count. Use the measured query plans to decide whether any schema changes are worthwhile.
