"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, CircleDot } from "lucide-react";
import type { Match, MatchEvent } from "@/lib/types";
import { useUI } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { asMomentum, asStats, eventLabel, matchEvents, teamName, teamShort } from "./format";

// The feed describes events, not optical tracking. Only highlight the reported side.
export function LiveTracker({
  match,
  events,
  small = false,
}: {
  match: Match;
  events: MatchEvent[];
  small?: boolean;
}) {
  const hidden = useUI((s) => s.spoilerFree) && match.status === "FINISHED";
  const last = hidden ? undefined : matchEvents(events).at(-1);
  const possession = asStats(match).find((s) => /possession/i.test(s.label));
  const side = last?.side;
  return (
    <section
      className={
        small
          ? "grid grid-cols-[40%_1fr] items-center gap-x-4 gap-y-1"
          : "space-y-4 rounded-2xl border bg-card p-4 sm:p-5"
      }
    >
      {!small && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2 font-semibold text-foreground">
            <Activity size={16} className="text-live" /> Match events
          </span>
          <span>Illustrative view</span>
        </div>
      )}
      <div
        className={cn(
          "relative overflow-hidden rounded-xl border border-white/10 bg-[#0d302b]",
          small ? "row-span-3 h-[clamp(66px,10vh,100px)]" : "h-44 sm:h-56",
        )}
      >
        <svg
          viewBox="0 0 400 180"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          fill="none"
          aria-hidden
        >
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x={i * 68} width="34" height="180" fill="white" opacity=".025" />
          ))}
          <g stroke="white" strokeOpacity=".24">
            <path d="M200 0V180M0 35H62V145H0M400 35H338V145H400M0 64H21V116H0M400 64H379V116H400" />
            <circle cx="200" cy="90" r="32" />
          </g>
        </svg>
        {(["home", "away"] as const).map((team) => (
          <div
            key={team}
            className={cn(
              "absolute inset-y-0 grid w-1/2 place-content-center text-center",
              team === "home" ? "left-0 text-live" : "right-0 text-sky-300",
              side === team && "bg-current/10",
            )}
          >
            <span
              key={last?.id}
              className={cn(
                "rounded-full bg-background/85 font-bold",
                small ? "px-1 text-xs" : "px-3 py-1.5 text-sm",
                side === team && "event-flash",
              )}
            >
              {teamShort(match, team)}
            </span>
          </div>
        ))}
        {!small && (
          <span className="absolute inset-x-0 bottom-2 text-center text-xs text-white/75">
            Team indicator · No positional feed
          </span>
        )}
      </div>
      {small && <span className="text-xs text-muted-foreground">Illustrative view</span>}
      <div aria-live="polite" className="flex items-center gap-2 text-sm">
        <CircleDot size={15} className="shrink-0 text-live" />
        {hidden
          ? "Result hidden"
          : last
            ? [last.minute, eventLabel(last.event_type), last.player_name || teamName(match, last.side)]
                .filter(Boolean)
                .join(" · ")
            : match.status === "UPCOMING"
              ? "Waiting for kick-off"
              : "No events reported yet"}
      </div>
      {!hidden && possession && (
        <div className="space-y-2">
          <div className="flex justify-between text-xs tabular-nums">
            <b className="text-live">{possession.home}%</b> Possession{" "}
            <b className="text-sky-300">{possession.away}%</b>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-sky-400">
            <div
              className="h-full bg-live"
              style={{ width: Math.max(0, Math.min(100, possession.home)) + "%" }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export function useGoalFlash(match: Match, onGoal?: () => void) {
  const prev = useRef({ id: match.id, total: match.home_score + match.away_score });
  const [flash, setFlash] = useState(false);
  const total = match.home_score + match.away_score;
  const cb = useRef(onGoal);
  useEffect(() => {
    cb.current = onGoal;
  }, [onGoal]);
  useEffect(() => {
    const goal = prev.current.id === match.id && total > prev.current.total && match.status === "LIVE";
    prev.current = { id: match.id, total };
    setFlash(goal);
    if (!goal) return;
    cb.current?.();
    const timer = window.setTimeout(() => setFlash(false), 2400);
    return () => clearTimeout(timer);
  }, [match.id, total, match.status]);
  return flash;
}

export function MomentumStrip({
  match,
  onMinute,
  compact = false,
}: {
  match: Match;
  compact?: boolean;
  onMinute?: (minute: string) => void;
}) {
  const points = asMomentum(match.momentum);
  const [selected, setSelected] = useState("");
  if (!points.length) return null;
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value)));
  return (
    <div className="space-y-2">
      {!compact && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Match momentum</span>
          <span>{selected || points.at(-1)?.label}</span>
        </div>
      )}
      <div
        aria-label="Match momentum"
        className={cn(
          "relative flex items-stretch gap-0.5 before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-white/15",
          compact ? "h-10" : "h-20",
        )}
      >
        {points.map((point, i) => {
          const bar = (
            <span
              className={cn(
                "absolute inset-x-0 rounded-[2px]",
                point.value >= 0 ? "bottom-1/2 bg-live" : "top-1/2 bg-sky-400",
              )}
              style={{ height: (Math.abs(point.value) / max) * 47 + "%" }}
            />
          );
          const title = point.label + " · " + point.value;
          return onMinute ? (
            <button
              key={i}
              title={title}
              aria-label={"Explore " + title}
              className="relative min-w-0 flex-1 hover:bg-white/10 focus:bg-white/10"
              onClick={() => {
                setSelected(point.label);
                onMinute(point.label);
              }}
            >
              {bar}
            </button>
          ) : (
            <span key={i} className="relative flex-1" title={title}>
              {bar}
            </span>
          );
        })}
      </div>
      {!compact && (
        <div className="flex justify-between text-xs">
          <span className="text-live">{teamShort(match, "home")}</span>
          <span className="text-sky-300">{teamShort(match, "away")}</span>
        </div>
      )}
    </div>
  );
}
