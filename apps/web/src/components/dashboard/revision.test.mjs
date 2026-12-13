import test from "node:test";
import assert from "node:assert/strict";

// Pure logic mirrors apps/web/src/components/dashboard/revision.ts so Node can execute
// it directly without a bundler, while tsc validates the TypeScript source.
function revisionOf(item) {
  return typeof item?.revision === "number" && Number.isFinite(item.revision) ? item.revision : 0;
}

function mergeMatchRevision(current, incoming) {
  if (!current) return incoming;
  const curRev = revisionOf(current);
  const incRev = revisionOf(incoming);
  if (curRev > 0 && incRev > 0 && incRev < curRev) {
    return current;
  }
  return incoming;
}

function mergeMatchListRevision(previous, incoming) {
  if (!previous || previous.length === 0) return incoming;
  const prevById = new Map(previous.map((m) => [m.id, m]));
  return incoming.map((m) => mergeMatchRevision(prevById.get(m.id), m));
}

function applySSEStateRevision(current, update, preserveMinute = false) {
  if (current.id !== update.match_id) return current;
  const curRev = revisionOf(current);
  const incRev = revisionOf(update);
  if (curRev > 0 && incRev > 0 && incRev < curRev) {
    return current;
  }
  return {
    ...current,
    home_score: update.home_score,
    away_score: update.away_score,
    status: update.status ?? current.status,
    minute: preserveMinute ? current.minute : (update.minute ?? current.minute),
    revision: incRev > 0 ? incRev : current.revision,
  };
}

test("delayed HTTP 0-0 response does not undo a newer SSE 1-0 goal", () => {
  const initial = {
    id: "m1",
    status: "LIVE",
    minute: "10'",
    home_score: 0,
    away_score: 0,
    revision: 1,
  };

  // SSE delivers goal at revision 2.
  const afterSSE = applySSEStateRevision(initial, {
    match_id: "m1",
    status: "LIVE",
    minute: "12'",
    home_score: 1,
    away_score: 0,
    revision: 2,
  });
  assert.equal(afterSSE.home_score, 1);
  assert.equal(afterSSE.revision, 2);

  // Delayed HTTP list response from before the goal arrives at revision 1.
  const afterDelayedHTTP = mergeMatchListRevision([afterSSE], [initial]);
  assert.equal(afterDelayedHTTP[0].home_score, 1);
  assert.equal(afterDelayedHTTP[0].revision, 2);
});

test("newer VAR revision can reduce score from 1-0 back to 0-0", () => {
  const afterGoal = {
    id: "m1",
    status: "LIVE",
    minute: "12'",
    home_score: 1,
    away_score: 0,
    revision: 2,
  };

  const afterVAR = applySSEStateRevision(afterGoal, {
    match_id: "m1",
    status: "LIVE",
    minute: "14'",
    home_score: 0,
    away_score: 0,
    revision: 3,
  });
  assert.equal(afterVAR.home_score, 0);
  assert.equal(afterVAR.away_score, 0);
  assert.equal(afterVAR.revision, 3);

  // Out-of-order SSE message from revision 2 must not re-apply the disallowed goal.
  const afterStaleSSE = applySSEStateRevision(afterVAR, {
    match_id: "m1",
    status: "LIVE",
    minute: "12'",
    home_score: 1,
    away_score: 0,
    revision: 2,
  });
  assert.equal(afterStaleSSE.home_score, 0);
  assert.equal(afterStaleSSE.revision, 3);
});
