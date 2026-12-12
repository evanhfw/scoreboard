"use client";

import Link from "next/link";
import { LayoutGrid, Pin, PinOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { usePinToggle, usePinnedMatches } from "./queries";
import { displayScore, scoreVisible } from "./format";
import { LiveDot, MatchTeamLogo } from "./bits";
import { MatchMini } from "./match-row";
import type { Match } from "@/lib/types";

export function StickyPinnedBar() {
  const pinned = useUI((s) => s.pinned);
  const matches = usePinnedMatches(pinned);
  const togglePin = usePinToggle();

  return (
    <div className="sticky top-14 z-30 -mx-3 border-b border-border/70 bg-background/95 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5 lg:hidden">
      {matches.length === 0 ? (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Pin className="size-3.5" /> Belum ada match di-pin
          </span>
          <span>Tap ikon pin di jadwal</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {matches.map((m) => (
            <MatchMini key={m.id} match={m} onRemove={() => togglePin(m.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

export function PinnedRailCard({ match }: { match: Match }) {
  const togglePin = usePinToggle();
  const spoilerFree = useUI((s) => s.spoilerFree);
  const isLive = match.status === "LIVE";

  return (
    <div
      className={cn(
        "rounded-xl border bg-elevated/60 p-3 transition-colors hover:bg-elevated",
        isLive ? "border-live/35" : "border-border",
      )}
    >
      <div className="mb-2 flex items-center justify-between text-[10px]">
        <span
          className={cn(
            "flex items-center gap-1.5 font-semibold tabular-nums",
            isLive ? "text-live" : "text-muted-foreground",
          )}
        >
          {isLive && <LiveDot />}
          {isLive ? `LIVE ${match.minute}` : match.status === "FINISHED" ? "FT" : match.status === "POSTPONED" ? "Tunda" : "Menunggu"}
        </span>
        <button
          type="button"
          onClick={() => togglePin(match.id)}
          className="text-muted-foreground hover:text-foreground"
          title="Lepas pin"
          aria-label="Lepas pin"
        >
          <PinOff className="size-3.5" />
        </button>
      </div>
      <Link href={`/matches/${encodeURIComponent(match.id)}`} className="block space-y-1.5">
        {(["home", "away"] as const).map((side) => (
          <div key={side} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
              <MatchTeamLogo match={match} side={side} size={18} />
              <span className="truncate">
                {side === "home"
                  ? match.home_team?.name ?? "Home"
                  : match.away_team?.name ?? "Away"}
              </span>
            </span>
            <span className="text-xs font-bold tabular-nums">
              {scoreVisible(spoilerFree, match) && match.status !== "UPCOMING"
                ? displayScore(spoilerFree, match, side)
                : "–"}
            </span>
          </div>
        ))}
      </Link>
    </div>
  );
}

export function PinnedRail() {
  const pinned = useUI((s) => s.pinned);
  const matches = usePinnedMatches(pinned);

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Pin className="size-4 text-live" />
          <h2 className="text-sm font-semibold">Pinned Matches</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/live-wall"
            className="rounded-lg border border-live/30 bg-live/15 px-2 py-0.5 text-[10px] font-semibold text-live transition-colors hover:bg-live/25"
          >
            Live Wall
          </Link>
          <span className="rounded-full bg-elevated px-2 py-0.5 text-[11px] tabular-nums text-foreground">
            {matches.length}
          </span>
        </div>
      </div>
      {matches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/60 px-3 py-5 text-center">
          <Pin className="mx-auto mb-1.5 size-5 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">Belum ada laga yang di-pin.</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground/80">
            Klik ikon pin di match card untuk memantau skor di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {matches.map((m) => (
            <PinnedRailCard key={m.id} match={m} />
          ))}
        </div>
      )}
      <Link
        href="/live-wall"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background/60 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <LayoutGrid className="size-3.5" /> Buka Live Wall
      </Link>
    </section>
  );
}
