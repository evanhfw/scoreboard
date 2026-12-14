"use client";

import { useEffect, useRef, useState } from "react";
import type { Match } from "@/lib/types";
import { cn } from "@/lib/utils";
import { asMomentum, teamShort } from "./format";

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
