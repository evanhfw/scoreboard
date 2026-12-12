"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarX, ChevronRight, LayoutGrid, Pin, Star, Trophy } from "lucide-react";
import { subscribeSSE } from "@/lib/api";
import type { Match, MatchDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyBox, LiveDot, LoadingBlock, MatchTeamLogo, QueryError } from "./bits";
import { MatchRow } from "./match-row";
import { StickyPinnedBar } from "./pinned";
import {
  useFavorites,
  useMatches,
  usePinnedMatches,
} from "./queries";
import {
  dateStrip,
  displayScore,
  formatTimeWIB,
  parseSSEEvent,
  parseSSEState,
  teamName,
  wibDateKey,
} from "./format";

type Filter = "all" | "live" | "pinned" | "my-teams" | "big-match";

function filterLabel(id: Filter, liveCount: number, pinnedCount: number): string {
  if (id === "live") return `Live (${liveCount})`;
  if (id === "pinned") return `Pinned (${pinnedCount})`;
  if (id === "my-teams") return "My Teams";
  if (id === "big-match") return "Big Match";
  return "All";
}

export function MatchesFeed() {
  const queryClient = useQueryClient();
  const today = wibDateKey();
  const [selectedDate, setSelectedDate] = useState(today);
  const [filter, setFilter] = useState<Filter>("all");
  const spoilerFree = useUI((s) => s.spoilerFree);
  const pinnedIds = useUI((s) => s.pinned);
  const pinnedMatches = usePinnedMatches(pinnedIds);
  const matchesQuery = useMatches(selectedDate);
  const liveQuery = useMatches(undefined, "LIVE");
  const favoritesQuery = useFavorites();
  const favorites = favoritesQuery.data ?? [];

  useEffect(() => {
    const applyScore = (
      matchId: string,
      home: number,
      away: number,
      minute?: string,
      status?: Match["status"],
    ) => {
      queryClient.setQueriesData<Match[]>({ queryKey: ["matches"] }, (old) =>
        old?.map((m) =>
          m.id === matchId
            ? {
                ...m,
                home_score: home,
                away_score: away,
                minute: minute ?? m.minute,
                status: status ?? m.status,
              }
            : m,
        ),
      );
      queryClient.setQueryData<MatchDetail>(["match", matchId], (old) =>
        old
          ? {
              ...old,
              match: {
                ...old.match,
                home_score: home,
                away_score: away,
                minute: minute ?? old.match.minute,
                status: status ?? old.match.status,
              },
            }
          : old,
      );
    };
    return subscribeSSE("/api/v1/stream/matches", {
      state: (raw) => {
        const s = parseSSEState(raw);
        if (s) applyScore(s.match_id, s.home_score, s.away_score, s.minute, s.status);
      },
      match: (raw) => {
        const e = parseSSEEvent(raw);
        if (e) applyScore(e.match_id, e.home_score, e.away_score, e.minute);
      },
    });
  }, [queryClient]);

  const liveMatches = liveQuery.data ?? [];
  const liveCount = liveMatches.length;
  const dates = useMemo(() => dateStrip(today), [today]);

  const matches = useMemo<Match[]>(() => {
    const base = filter === "live" ? liveMatches : matchesQuery.data ?? [];
    if (filter === "pinned") return pinnedMatches;
    if (filter === "my-teams") {
      return base.filter(
        (m) => favorites.includes(m.home_team_id) || favorites.includes(m.away_team_id),
      );
    }
    if (filter === "big-match") return base.filter((m) => m.is_big_match);
    return [...base].sort((a, b) => a.kickoff_at.localeCompare(b.kickoff_at));
  }, [filter, liveMatches, matchesQuery.data, pinnedMatches, favorites]);

  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; flag?: string; matches: Match[] }>();
    for (const match of matches) {
      const key = match.league_id;
      const entry = map.get(key) ?? {
        name: match.league?.name ?? key,
        flag: match.league?.flag,
        matches: [],
      };
      entry.matches.push(match);
      map.set(key, entry);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [matches]);

  const filters: Filter[] = ["all", "live", "pinned", "my-teams", "big-match"];
  const showMatches = filter === "live" ? liveQuery : matchesQuery;
  const showingEverything = filter === "all" || filter === "big-match";

  return (
    <div className="space-y-4">
      <StickyPinnedBar />

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight">Matchday Hub</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {liveCount > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <LiveDot /> {liveCount} laga live sekarang
              </span>
            ) : (
              "Jadwal, skor live, dan analitik dalam satu layar."
            )}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/live-wall">
            <LayoutGrid /> Live Wall
          </Link>
        </Button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {dates.map((d) => {
          const active = filter === "all" && selectedDate === d.key;
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => {
                setSelectedDate(d.key);
                setFilter("all");
              }}
              className={cn(
                "min-w-[82px] shrink-0 rounded-xl border px-3.5 py-2 text-center transition-colors",
                active
                  ? "border-live/50 bg-elevated text-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "block text-[10px] uppercase tracking-wider",
                  active ? "font-semibold text-live" : "text-muted-foreground",
                )}
              >
                {d.title || d.weekday}
              </span>
              <span className="mt-0.5 block text-xs font-semibold tabular-nums">{d.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {filters.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "border-live bg-live font-semibold text-emerald-950"
                  : "border-border bg-card text-foreground/80 hover:bg-elevated",
              )}
            >
              {filterLabel(f, liveCount, pinnedMatches.length)}
            </button>
          );
        })}
      </div>

      {liveMatches.length > 0 && filter !== "live" && (
        <section className="rounded-2xl border border-live/30 bg-live/5 p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-live">
              <LiveDot /> Live Wall
              <span className="text-[10px] font-normal text-muted-foreground">
                {liveMatches.length} laga berjalan
              </span>
            </div>
            <Link href="/live-wall" className="text-[11px] font-semibold text-live hover:underline">
              Buka semua →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {liveMatches.slice(0, 4).map((m) => (
              <Link
                key={m.id}
                href={`/matches/${encodeURIComponent(m.id)}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 transition-colors hover:border-live/40"
              >
                <span className="flex min-w-0 items-center gap-2 text-xs">
                  <MatchTeamLogo match={m} side="home" size={18} />
                  <span className="max-w-16 truncate font-medium">{m.home_team?.short_name ?? "HOM"}</span>
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums text-live">
                  {displayScore(spoilerFree, m, "home")}-{displayScore(spoilerFree, m, "away")}
                </span>
                <span className="flex min-w-0 items-center justify-end gap-2 text-xs">
                  <span className="max-w-16 truncate font-medium">{m.away_team?.short_name ?? "AWY"}</span>
                  <MatchTeamLogo match={m} side="away" size={18} />
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-live">{m.minute}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {filter === "my-teams" && favoritesQuery.isError && (
        <div className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
          Masuk untuk menyinkronkan tim favorit.{" "}
          <Link href="/signin" className="font-semibold text-live hover:underline">
            Masuk sekarang
          </Link>
        </div>
      )}

      {showMatches.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-40 rounded-xl bg-elevated" />
          <LoadingBlock rows={4} />
        </div>
      ) : showMatches.isError ? (
        <QueryError error={showMatches.error} onRetry={() => void showMatches.refetch()} />
      ) : matches.length === 0 ? (
        <EmptyBox
          icon={
            filter === "pinned" ? (
              <Pin className="size-7" />
            ) : filter === "my-teams" ? (
              <Star className="size-7" />
            ) : filter === "big-match" ? (
              <Trophy className="size-7" />
            ) : (
              <CalendarX className="size-7" />
            )
          }
          title="Tidak ada pertandingan di filter ini"
          description={
            filter === "my-teams"
              ? "Follow klub terlebih dahulu agar jadwal mereka muncul di sini."
              : filter === "pinned"
                ? "Pin laga dari jadwal agar muncul di Sticky Pinned Bar dan Live Wall."
                : "Coba ganti tanggal atau lihat seluruh laga hari ini."
          }
          action={
            <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
              Lihat Semua Jadwal
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {grouped.map(([leagueId, group]) => (
            <section
              key={leagueId}
              className="overflow-hidden rounded-2xl border border-border bg-card"
            >
              <div className="flex items-center justify-between border-b border-border bg-elevated/40 px-4 py-3">
                <Link
                  href={`/leagues/${encodeURIComponent(leagueId)}`}
                  className="flex items-center gap-2 text-left transition-colors hover:text-live"
                >
                  <span className="text-base">{group.flag ?? "🏳️"}</span>
                  <span className="text-xs font-semibold tracking-tight">{group.name}</span>
                  <span className="text-[11px] text-muted-foreground">
                    • {group.matches.length} laga
                  </span>
                </Link>
                <Link
                  href={`/leagues/${encodeURIComponent(leagueId)}`}
                  className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Klasemen <ChevronRight className="size-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-border/70">
                {group.matches.map((m) => (
                  <MatchRow key={m.id} match={m} />
                ))}
              </div>
            </section>
          ))}

          {showingEverything && spoilerFree && (
            <p className="text-center text-[11px] text-muted-foreground">
              Spoiler-Free aktif — skor laga selesai disembunyikan. Tekan{" "}
              <kbd className="rounded border border-border px-1">S</kbd> untuk mematikan.
            </p>
          )}
        </div>
      )}

      {filter === "all" && (
        <div className="grid gap-2 sm:grid-cols-3">
          {(matchesQuery.data ?? [])
            .filter((m) => m.status !== "FINISHED")
            .slice(0, 3)
            .map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground"
              >
                <span className="truncate">
                  {teamName(m, "home")} vs {teamName(m, "away")}
                </span>
                <a
                  href={`/api/v1/matches/${encodeURIComponent(m.id)}/ics`}
                  className="ml-2 shrink-0 font-semibold text-live hover:underline"
                >
                  .ics
                </a>
              </div>
            ))}
        </div>
      )}

      {filter === "live" && liveMatches.length > 0 && (
        <p className="text-center text-[11px] text-muted-foreground">
          {liveMatches
            .slice(0, 2)
            .map((m) => `${teamName(m, "home")} ${displayScore(spoilerFree, m, "home")}-${displayScore(spoilerFree, m, "away")} ${teamName(m, "away")}`)
            .join(" • ")}{" "}
          — diperbarui {formatTimeWIB(new Date().toISOString())} WIB
        </p>
      )}
    </div>
  );
}
