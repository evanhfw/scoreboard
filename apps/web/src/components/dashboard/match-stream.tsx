"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { subscribeSSE } from "@/lib/api";
import type { Match, MatchDetail } from "@/lib/types";
import { parseSSEEvent, parseSSEState, type SSEEvent, type SSEState } from "./format";
import { applySSEStateRevision } from "./revision";

// Share one connection across fixtures, match detail, pins and the wall.
export function MatchStream() {
  const client = useQueryClient();
  const [status, setStatus] = useState("");
  useEffect(() => {
    let lost = false;
    let disconnect: (() => void) | undefined;
    let timer: number | undefined;
    function apply(s: SSEState, event?: SSEEvent) {
      const update = (m: Match): Match => applySSEStateRevision(m, s, Boolean(event));
      client.setQueriesData<Match[]>(
        {
          queryKey: ["matches"],
          predicate: (q) => (q.state.data as Match[] | undefined)?.some((m) => m.id === s.match_id) ?? false,
        },
        (old) => old?.map(update),
      );
      client.setQueryData<MatchDetail>(["match", s.match_id], (old) => {
        if (!old) return old;
        const curRev = old.match.revision ?? 0;
        const incRev = s.revision ?? 0;
        if (curRev > 0 && incRev > 0 && incRev < curRev) {
          return old;
        }
        const match = update(old.match);
        const events = old.events;
        if (!event?.event_type || !event.side) return { ...old, match };
        const id =
          event.event_id || [s.match_id, event.minute, event.event_type, event.player_name].join("-");
        if (events.some((e) => e.id === id)) return { ...old, match };
        return {
          ...old,
          match,
          events: [
            ...events,
            {
              id,
              match_id: s.match_id,
              minute: event.minute ?? "",
              event_type: event.event_type,
              side: event.side,
              player_id: event.player_id ?? "",
              player_name: event.player_name ?? "",
              detail: event.detail ?? "",
            },
          ],
        };
      });
      if (s.status && s.status !== "LIVE")
        client.setQueriesData<Match[]>({ queryKey: ["matches", "", "LIVE"] }, (old) =>
          old?.filter((m) => m.id !== s.match_id),
        );
      if (
        s.status === "LIVE" &&
        !client
          .getQueriesData<Match[]>({ queryKey: ["matches", "", "LIVE"] })
          .some(([, rows]) => rows?.some((m) => m.id === s.match_id))
      ) {
        void client.invalidateQueries({ queryKey: ["matches", "", "LIVE"] });
      }
    }
    function connect() {
      disconnect?.();
      clearTimeout(timer);
      if (!navigator.onLine) {
        lost = true;
        setStatus("You’re offline. Showing saved data where available.");
        return;
      }
      disconnect = subscribeSSE(
        "/api/v1/stream/matches",
        {
          state: (raw) => {
            const s = parseSSEState(raw);
            if (s) apply(s);
          },
          match: (raw) => {
            const e = parseSSEEvent(raw);
            if (e) apply(e, e);
          },
          resync: () => {
            for (const key of ["matches", "match"]) void client.invalidateQueries({ queryKey: [key] });
          },
        },
        (ok) => {
          if (!ok) {
            lost = true;
            setStatus("Reconnecting to live updates… Scores may be delayed.");
            disconnect?.();
            timer = window.setTimeout(connect, 10000);
          } else {
            setStatus("");
            if (lost) {
              for (const key of ["matches", "match"]) void client.invalidateQueries({ queryKey: [key] });
              lost = false;
            }
          }
        },
      );
    }
    connect();
    window.addEventListener("online", connect);
    window.addEventListener("offline", connect);
    return () => {
      clearTimeout(timer);
      disconnect?.();
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", connect);
    };
  }, [client]);
  return status ? (
    <p role="status" className="mb-4 rounded-xl bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
      {status}
    </p>
  ) : null;
}

// Public snapshots only. Avoid showing another date or time zone's fixtures.
export function useSnapshot<T>(key: string, data: T | undefined, updated: number) {
  const [saved, setSaved] = useState<{ key: string; data: T; updated: number }>();
  useEffect(() => {
    try {
      const name = "rondo-public:" + key;
      if (data !== undefined && updated) {
        const value = { key, data, updated };
        localStorage.setItem(name, JSON.stringify(value));
        const keys = Object.keys(localStorage).filter((k) => k.startsWith("rondo-public:"));
        if (keys.length > 12) {
          keys.sort(
            (a, b) =>
              JSON.parse(localStorage.getItem(a)!).updated - JSON.parse(localStorage.getItem(b)!).updated,
          );
          keys.slice(0, -12).forEach((k) => localStorage.removeItem(k));
        }
      } else {
        const raw = localStorage.getItem(name);
        if (raw) setSaved(JSON.parse(raw));
      }
    } catch {
      /* Storage is optional in private browsing. */
    }
  }, [key, data, updated]);
  return saved?.key === key ? saved : undefined;
}
export function LastUpdate({ time, retry }: { time: number; retry: () => void }) {
  return (
    <div
      role="status"
      className="flex justify-between gap-3 rounded-xl bg-amber-400/10 px-4 py-3 text-xs text-amber-200"
    >
      Last updated {new Date(time).toLocaleString("en-GB")}{" "}
      <button onClick={retry} className="underline">
        Retry
      </button>
    </div>
  );
}
