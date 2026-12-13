import type { Match, MatchDetail } from "@/lib/types";
import type { SSEState } from "./format";

function revisionOf(item: { revision?: number } | undefined | null): number {
  return typeof item?.revision === "number" && Number.isFinite(item.revision)
    ? item.revision
    : 0;
}

/**
 * Merges an incoming match update against a cached match using monotonic revisions.
 * - A lower revision is ignored so a late HTTP response cannot undo a newer SSE goal.
 * - A higher revision always wins, including when VAR reduces the score.
 */
export function mergeMatchRevision(
  current: Match | undefined,
  incoming: Match,
): Match {
  if (!current) return incoming;
  const curRev = revisionOf(current);
  const incRev = revisionOf(incoming);
  if (curRev > 0 && incRev > 0 && incRev < curRev) {
    return current;
  }
  return incoming;
}

/**
 * Merges a freshly fetched match list against cached matches without allowing
 * stale match snapshots (lower revision) to overwrite newer state already in cache.
 */
export function mergeMatchListRevision(
  previous: Match[] | undefined,
  incoming: Match[],
): Match[] {
  if (!previous || previous.length === 0) return incoming;
  const prevById = new Map(previous.map((m) => [m.id, m]));
  return incoming.map((m) => mergeMatchRevision(prevById.get(m.id), m));
}

/**
 * Merges a freshly fetched MatchDetail against cached detail while respecting revision ordering.
 */
export function mergeMatchDetailRevision(
  previous: MatchDetail | undefined,
  incoming: MatchDetail,
): MatchDetail {
  if (!previous) return incoming;
  const curRev = revisionOf(previous.match);
  const incRev = revisionOf(incoming.match);
  if (curRev > 0 && incRev > 0 && incRev < curRev) {
    return previous;
  }
  return incoming;
}

/**
 * Applies an SSE state/event update to a cached match, rejecting out-of-order lower revisions
 * while allowing higher revisions (including VAR score reductions) to take effect.
 */
export function applySSEStateRevision(
  current: Match,
  update: SSEState,
  preserveMinute = false,
): Match {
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
