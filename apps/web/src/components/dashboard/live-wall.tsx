"use client";

import Link from "next/link";
import { LayoutGrid, Pin, Plus, X } from "lucide-react";
import type { Match } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import { EmptyBox, LiveDot, MatchTeamLogo } from "./bits";
import { asStats } from "./format";
import { useMatches, usePinToggle, usePinnedMatches } from "./queries";

function WallCard({ match }: { match: Match }) {
  const spoilerFree = useUI((s) => s.spoilerFree);
  const togglePin = usePinToggle();
  const isLive = match.status === "LIVE";
  const possession = asStats(match.stats).find((s) => s.label.toLowerCase().includes("possession"));
  const hideScore = spoilerFree && match.status === "FINISHED";
  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 rounded-2xl border bg-card p-4",
        isLive ? "border-live/40" : "border-border",
      )}
    >
      <div className="flex items-center justify-between text-[11px]">
        <span
          className={cn(
            "flex items-center gap-1.5 font-semibold tabular-nums",
            isLive ? "text-live" : "text-muted-foreground",
          )}
        >
          {isLive && <LiveDot />}
          {isLive ? `LIVE ${match.minute}` : match.status === "FINISHED" ? "FT" : match.status === "POSTPONED" ? "Tunda" : "Menunggu"}
          {" • "}
          {match.league?.flag} {match.league?.name ?? match.league_id}
        </span>
        <button
          type="button"
          onClick={() => togglePin(match.id)}
          className="rounded p-1 text-muted-foreground transition-colors hover:text-rose-400"
          title="Lepas pin"
          aria-label="Lepas pin"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <Link href={`/matches/${encodeURIComponent(match.id)}`} className="grid grid-cols-3 items-center py-1 text-center">
        <span className="flex flex-col items-center gap-1.5">
          <MatchTeamLogo match={match} side="home" size={34} />
          <span className="max-w-full truncate text-xs font-semibold">
            {match.home_team?.short_name ?? "HOM"}
          </span>
        </span>
        <span className={cn("text-2xl font-extrabold tabular-nums", isLive ? "text-live" : "text-foreground")}>
          {match.status === "UPCOMING" || hideScore
            ? "VS"
            : `${match.home_score} - ${match.away_score}`}
        </span>
        <span className="flex flex-col items-center gap-1.5">
          <MatchTeamLogo match={match} side="away" size={34} />
          <span className="max-w-full truncate text-xs font-semibold">
            {match.away_team?.short_name ?? "AWY"}
          </span>
        </span>
      </Link>

      {possession && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
            <span>{possession.home}%</span>
            <span>Possession</span>
            <span>{possession.away}%</span>
          </div>
          <div className="flex h-1.5 overflow-hidden rounded-full bg-elevated">
            <div style={{ width: `${possession.home}%` }} className="bg-live" />
            <div style={{ width: `${possession.away}%` }} className="bg-sky-500" />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border/70 pt-2">
        <span className="text-[10px] text-muted-foreground">
          📺 {match.broadcast_label ?? match.league?.broadcast_label ?? "Siaran lokal"}
        </span>
        <Link
          href={`/matches/${encodeURIComponent(match.id)}`}
          className="text-xs font-semibold text-live hover:underline"
        >
          Full Match →
        </Link>
      </div>
    </div>
  );
}

export function LiveWall() {
  const pinnedIds = useUI((s) => s.pinned);
  const pinned = usePinnedMatches(pinnedIds);
  const live = useMatches(undefined, "LIVE");
  const ids = new Set(pinned.map((m) => m.id));
  const extraLive = (live.data ?? []).filter((m) => !ids.has(m.id));
  const matches = [...pinned, ...extraLive];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <LayoutGrid className="size-5 text-live" /> Live Wall (Multi-Match)
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Pantau Pinned Matches dan seluruh laga live berdampingan dalam satu layar.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/matches">
            <Plus /> Pin Laga Lain
          </Link>
        </Button>
      </div>

      {matches.length === 0 ? (
        <EmptyBox
          icon={<Pin className="size-8" />}
          title="Live Wall Masih Kosong"
          description="Pin 2 atau lebih pertandingan dari halaman jadwal untuk memantaunya berdampingan di sini, atau tunggu laga live berikutnya."
          action={
            <Button asChild>
              <Link href="/matches">Ke Halaman Jadwal</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {matches.map((m) => (
              <WallCard key={m.id} match={m} />
            ))}
          </div>
          {pinned.length < 2 && (
            <p className="text-center text-[11px] text-muted-foreground">
              Tip: pin minimal 2 laga agar Live Wall menampilkan perbandingan multi-match.
            </p>
          )}
        </>
      )}
    </div>
  );
}
