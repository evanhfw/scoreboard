"use client";

import Link from "next/link";
import { CalendarPlus, Pin, PinOff } from "lucide-react";
import type { Match } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { usePinToggle } from "./queries";
import {
  displayScore,
  formatTimeWIB,
  scoreVisible,
  teamName,
} from "./format";
import { LiveDot, MatchTeamLogo } from "./bits";

export function MatchRow({ match, dense = false }: { match: Match; dense?: boolean }) {
  const spoilerFree = useUI((s) => s.spoilerFree);
  const pinned = useUI((s) => s.pinned.includes(match.id));
  const togglePin = usePinToggle();
  const isLive = match.status === "LIVE";
  const broadcast = match.broadcast_label ?? match.league?.broadcast_label;

  return (
    <div
      className={cn(
        "group flex items-center gap-2 px-3 transition-colors hover:bg-elevated/45 sm:gap-3 sm:px-4",
        dense ? "py-2" : "py-3",
      )}
    >
      <Link
        href={`/matches/${encodeURIComponent(match.id)}`}
        className="w-14 shrink-0 text-left sm:w-[72px]"
      >
        {isLive ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tabular-nums text-live">
            <LiveDot /> {match.minute || "LIVE"}
          </span>
        ) : match.status === "FINISHED" ? (
          <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">FT</span>
        ) : match.status === "POSTPONED" ? (
          <span className="text-[11px] font-semibold text-muted-foreground">Tunda</span>
        ) : (
          <>
            <span className="block text-xs font-semibold tabular-nums">
              {formatTimeWIB(match.kickoff_at)}
            </span>
            <span className="block text-[10px] text-muted-foreground">WIB</span>
          </>
        )}
        {match.is_big_match && (
          <span className="mt-1 inline-block rounded border border-amber-500/25 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-400">
            BIG
          </span>
        )}
      </Link>

      <Link
        href={`/matches/${encodeURIComponent(match.id)}`}
        className="min-w-0 flex-1 space-y-1.5 text-left"
      >
        {(["home", "away"] as const).map((side) => (
          <div key={side} className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <MatchTeamLogo match={match} side={side} size={20} />
              <span className="truncate text-xs font-medium text-foreground sm:text-sm">
                {teamName(match, side)}
              </span>
            </div>
            <span
              className={cn(
                "text-sm font-bold tabular-nums",
                isLive ? "text-live" : "text-foreground",
              )}
            >
              {match.status !== "UPCOMING" && scoreVisible(spoilerFree, match)
                ? displayScore(spoilerFree, match, side)
                : "–"}
            </span>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] text-muted-foreground">
          {broadcast && (
            <span className="inline-flex items-center gap-1 rounded border border-border/80 bg-background/80 px-1.5 py-0.5 text-muted-foreground">
              📺 {broadcast}
            </span>
          )}
          {spoilerFree && match.status === "FINISHED" && (
            <span className="text-amber-400/90">Spoiler-Free</span>
          )}
        </div>
      </Link>

      <div className="flex shrink-0 items-center gap-0.5 border-l border-border/60 pl-1">
        <button
          type="button"
          onClick={() => togglePin(match.id)}
          className={cn(
            "rounded-lg p-2 transition-colors",
            pinned
              ? "bg-live/15 text-live"
              : "text-muted-foreground hover:bg-elevated hover:text-foreground",
          )}
          title={pinned ? "Lepas Pin" : "Pin Match"}
          aria-label={pinned ? "Lepas pin" : "Pin match"}
          aria-pressed={pinned}
        >
          {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </button>
        <a
          href={`/api/v1/matches/${encodeURIComponent(match.id)}/ics`}
          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
          title="Export .ics"
          aria-label={`Export ${teamName(match, "home")} vs ${teamName(match, "away")} ke kalender`}
        >
          <CalendarPlus className="size-4" />
        </a>
      </div>
    </div>
  );
}

export function MatchMini({
  match,
  onRemove,
}: {
  match: Match;
  onRemove?: () => void;
}) {
  const spoilerFree = useUI((s) => s.spoilerFree);
  const isLive = match.status === "LIVE";
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-xl border bg-elevated/90 px-2.5 py-1.5",
        isLive ? "border-live/40" : "border-border",
      )}
    >
      <Link
        href={`/matches/${encodeURIComponent(match.id)}`}
        className="flex items-center gap-2 text-left"
      >
        {isLive && <LiveDot />}
        <span className="text-[11px] font-semibold text-foreground">
          {match.home_team?.short_name ?? "HOM"}
        </span>
        <span
          className={cn(
            "text-xs font-bold tabular-nums",
            isLive ? "text-live" : "text-foreground",
          )}
        >
          {scoreVisible(spoilerFree, match) && match.status !== "UPCOMING"
            ? `${displayScore(spoilerFree, match, "home")}-${displayScore(spoilerFree, match, "away")}`
            : "vs"}
        </span>
        <span className="text-[11px] font-semibold text-foreground">
          {match.away_team?.short_name ?? "AWY"}
        </span>
        <span
          className={cn(
            "text-[10px] tabular-nums",
            isLive ? "font-semibold text-live" : "text-muted-foreground",
          )}
        >
          {isLive ? match.minute : formatTimeWIB(match.kickoff_at)}
        </span>
      </Link>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="p-0.5 text-muted-foreground hover:text-foreground"
          aria-label="Lepas pin"
        >
          <PinOff className="size-3" />
        </button>
      )}
    </div>
  );
}
