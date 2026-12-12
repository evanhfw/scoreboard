"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Match, MatchEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LiveDot } from "./bits";
import { eventIcon } from "./format";

type Player = { x: number; y: number };

const HOME_433: Player[] = [
  { x: 7, y: 50 },
  { x: 22, y: 18 },
  { x: 22, y: 40 },
  { x: 22, y: 60 },
  { x: 22, y: 82 },
  { x: 36, y: 30 },
  { x: 36, y: 50 },
  { x: 36, y: 70 },
  { x: 45, y: 22 },
  { x: 45, y: 50 },
  { x: 45, y: 78 },
];

const AWAY_4231: Player[] = [
  { x: 93, y: 50 },
  { x: 78, y: 18 },
  { x: 78, y: 40 },
  { x: 78, y: 60 },
  { x: 78, y: 82 },
  { x: 66, y: 40 },
  { x: 66, y: 60 },
  { x: 58, y: 22 },
  { x: 58, y: 50 },
  { x: 58, y: 78 },
  { x: 50, y: 50 },
];

export function LiveTracker({
  match,
  events,
}: {
  match: Match;
  events: MatchEvent[];
}) {
  const isLive = match.status === "LIVE";
  const isFinished = match.status === "FINISHED";
  const homeShort = match.home_team?.short_name ?? "HOM";
  const awayShort = match.away_team?.short_name ?? "AWY";
  const homeColor = "#10B981";
  const awayColor = "#38BDF8";

  const [ball, setBall] = useState({ x: 50, y: 50 });
  const [pass, setPass] = useState<{ from: { x: number; y: number }; to: { x: number; y: number } } | null>(
    null,
  );
  const [tick, setTick] = useState(0);
  const reducedMotion = useRef(false);
  const ballRef = useRef(ball);

  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    if (reducedMotion.current) return;
    const interval = window.setInterval(() => {
      const attackingHome = Math.random() > 0.45;
      const base = attackingHome ? HOME_433 : AWAY_4231;
      const player = base[Math.floor(Math.random() * base.length)];
      const next = {
        x: Math.min(94, Math.max(6, player.x + (Math.random() * 18 - 9))),
        y: Math.min(90, Math.max(10, player.y + (Math.random() * 24 - 12))),
      };
      const prev = ballRef.current;
      ballRef.current = next;
      setPass({ from: prev, to: next });
      setBall(next);
      setTick((t) => t + 1);
    }, 1300);
    return () => window.clearInterval(interval);
  }, [match.id]);

  const lastEvent = useMemo(() => {
    const goals = [...events].reverse();
    return goals[0];
  }, [events]);

  const action = useMemo(() => {
    if (!lastEvent) {
      if (isLive) return `${homeShort} build-up play`;
      if (isFinished) return `FT • ${homeShort} ${match.home_score} - ${match.away_score} ${awayShort}`;
      return `Kick-Off ${homeShort} vs ${awayShort}`;
    }
    const icon = eventIcon(lastEvent.event_type);
    return `${icon} ${lastEvent.player_name || "Momen penting"} ${lastEvent.minute}`;
  }, [lastEvent, isLive, isFinished, homeShort, awayShort, match.home_score, match.away_score]);

  const headline = isLive
    ? lastEvent
      ? `${eventIcon(lastEvent.event_type)} ${lastEvent.detail || lastEvent.player_name || "Momen penting"}`
      : `${homeShort} membangun serangan...`
    : isFinished
      ? `Ringkasan Zona Akhir • ${homeShort} vs ${awayShort}`
      : `Formasi Awal • Kick-Off ${homeShort} vs ${awayShort}`;

  const statusBadge = isLive ? (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-live/35 bg-live/15 px-2 py-0.5 text-[10px] font-bold tabular-nums text-live">
      <LiveDot /> LIVE TRACKER
    </span>
  ) : isFinished ? (
    <span className="rounded-lg border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
      FT REPLAY
    </span>
  ) : (
    <span className="rounded-lg border border-border bg-elevated px-2 py-0.5 text-[10px] font-bold text-foreground">
      PRE-MATCH
    </span>
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/75 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {statusBadge}
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-foreground">{headline}</div>
            <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {isLive
                ? "Sinkronisasi real-time otomatis (Event-Driven)"
                : isFinished
                  ? match.stadium || "Tactical overview"
                  : match.stadium || "Menunggu kick-off"}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-border bg-elevated px-2 py-0.5 text-[10px] font-semibold tabular-nums text-live">
          {isLive
            ? `${ball.x > 50 ? homeShort : awayShort} Possession`
            : isFinished
              ? "Full Time"
              : "Waiting Kick-Off"}
        </span>
      </div>

      <div className="bg-[#080D15] p-3.5 sm:p-4">
        <div
          className="relative mx-auto aspect-[16/10] max-h-[300px] w-full select-none overflow-hidden rounded-xl border border-live/30 bg-[#0d1d1a] pointer-events-none"
          aria-hidden
        >
          <div
            className="absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-live/20 to-transparent transition-opacity duration-1000"
            style={{ opacity: ball.x > 55 ? 0.9 : 0.15 }}
          />
          <div
            className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-sky-500/15 to-transparent transition-opacity duration-1000"
            style={{ opacity: ball.x < 45 ? 0.9 : 0.15 }}
          />

          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <rect x="2" y="4" width="96" height="92" fill="none" stroke="rgba(16,185,129,0.4)" strokeWidth="0.6" />
            <line x1="50" y1="4" x2="50" y2="96" stroke="rgba(16,185,129,0.35)" strokeWidth="0.5" />
            <circle cx="50" cy="50" r="11" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="0.5" />
            <rect x="2" y="24" width="15" height="52" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="0.5" />
            <rect x="83" y="24" width="15" height="52" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="0.5" />
            <circle cx="11" cy="50" r="3" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="0.4" />
            <circle cx="89" cy="50" r="3" fill="none" stroke="rgba(16,185,129,0.35)" strokeWidth="0.4" />
            {pass && (
              <line
                x1={pass.from.x}
                y1={pass.from.y}
                x2={pass.to.x}
                y2={pass.to.y}
                stroke="#10B981"
                strokeWidth="0.6"
                strokeDasharray="2.4,1.6"
                opacity="0.7"
              />
            )}
          </svg>

          {HOME_433.map((p, i) => (
            <span
              key={`h-${i}`}
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border shadow transition-all duration-700"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                backgroundColor: homeColor,
                borderColor: "rgba(255,255,255,0.6)",
              }}
            >
              {i === 0 && <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[6px] font-bold text-white/80">GK</span>}
            </span>
          ))}
          {AWAY_4231.map((p, i) => (
            <span
              key={`a-${i}`}
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border shadow transition-all duration-700"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                backgroundColor: awayColor,
                borderColor: "rgba(255,255,255,0.6)",
              }}
            />
          ))}

          <span
            className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-out"
            style={{ left: `${ball.x}%`, top: `${ball.y}%` }}
          >
            <span className="absolute -inset-2 animate-ping rounded-full bg-live/35" />
            <span className="relative block size-3 rounded-full border border-live bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]" />
          </span>

          <div
            key={tick}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-live/40 bg-background/85 px-3 py-1 text-[10px] font-bold text-white shadow-lg backdrop-blur-md"
          >
            ⚡ {action}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/75 px-4 py-2.5 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-live" /> {homeShort} (4-3-3)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-sky-400" /> {awayShort} (4-2-3-1)
          </span>
        </div>
        <span className="text-[10px]">
          {isLive ? "Auto-live • Tanpa perlu klik" : "Tactical Overview"}
        </span>
      </div>
    </div>
  );
}

export function ScorePulse({
  value,
  flash,
  className,
}: {
  value: string;
  flash: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "tabular-nums transition-colors duration-500",
        flash && "animate-pulse text-live",
        className,
      )}
    >
      {value}
    </span>
  );
}
