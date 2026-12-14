"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Check, Plus, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyBox, QueryError, TeamLogo } from "./bits";
import { LeadersChart } from "./charts";
import { useLeagueCatalog, useLeaders, useStandings, useToggleLeague } from "./queries";
import type { PlayerStat } from "@/lib/types";

import { competitions as LEAGUES, usePreferences } from "./preferences";

export function LeagueView({ id }: { id: string }) {
  const router = useRouter();
  const catalog = useLeagueCatalog();
  const standings = useStandings(id);
  const leaders = useLeaders(id);
  const [tab, setTab] = useState<"standings" | "scorers" | "assists">("standings");
  const { leagues } = usePreferences();
  const toggleLeague = useToggleLeague();

  const leagueName = standings.data?.league?.name ?? LEAGUES.find((l) => l.id === id)?.label ?? id;
  const isFollowing = leagues.includes(id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Trophy className="size-5 text-live" /> Leagues & Leaders
            </h1>
            <button
              type="button"
              aria-pressed={isFollowing}
              onClick={() => toggleLeague(id, leagueName)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
                isFollowing
                  ? "border-live/35 bg-live/12 text-live hover:bg-live/20"
                  : "border-border bg-card text-muted-foreground hover:bg-elevated hover:text-foreground",
              )}
            >
              {isFollowing ? <Check size={13} /> : <Plus size={13} />}
              {isFollowing ? "Following" : "Follow"}
            </button>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {leagueName} {standings.data?.season && " · " + standings.data.season}
          </p>
        </div>
        <div className="flex max-w-full flex-wrap gap-1.5">
          {catalog.data?.length ? (
            <select
              aria-label="All competitions"
              className="w-full max-w-64 rounded-xl border bg-card px-3 py-1.5 text-xs text-foreground"
              value={id}
              onChange={(event) => router.push("/leagues/" + encodeURIComponent(event.target.value))}
            >
              {catalog.data.map((league) => (
                <option key={league.id} value={league.id}>{league.name}</option>
              ))}
            </select>
          ) : null}
          {LEAGUES.map((l) => (
            <Link
              key={l.id}
              href={`/leagues/${l.id}`}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                id === l.id
                  ? "border-live bg-live text-emerald-950"
                  : "border-border bg-card text-foreground/80 hover:bg-elevated",
              )}
            >
              {l.flag} {l.label}
            </Link>
          ))}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList variant="line" className="w-full justify-start border-b border-border pb-2">
          <TabsTrigger value="standings" className="px-3 text-xs">
            Standings
          </TabsTrigger>
          <TabsTrigger value="scorers" className="px-3 text-xs">
            Top Scorers
          </TabsTrigger>
          <TabsTrigger value="assists" className="px-3 text-xs">
            Top Assists
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "standings" ? (
        standings.isPending ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-9 rounded-lg bg-elevated" />
            ))}
          </div>
        ) : standings.isError ? (
          <QueryError
            error={standings.error}
            label="Standings unavailable"
            onRetry={() => void standings.refetch()}
          />
        ) : !standings.data?.rows.length ? (
          <p className="rounded-xl border p-5 text-sm text-muted-foreground">
            ESPN has no standings for this competition.
          </p>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-border bg-elevated/60 text-[11px] text-muted-foreground">
                  <tr>
                    <th className="py-2.5 pl-4 pr-2">#</th>
                    <th className="px-2 py-2.5">Team</th>
                    <th className="px-2 py-2.5 text-center">P</th>
                    <th className="px-2 py-2.5 text-center">W</th>
                    <th className="px-2 py-2.5 text-center">D</th>
                    <th className="px-2 py-2.5 text-center">L</th>
                    <th className="px-2 py-2.5 text-center">GD</th>
                    <th className="py-2.5 pl-2 pr-4 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {(standings.data?.rows ?? []).map((r) => (
                    <tr
                      key={`${r.team_id}-${r.rank}`}
                      className={cn(
                        "border-l-2 transition-colors hover:bg-elevated/40",
                        r.rank <= 2
                          ? "border-l-live"
                          : r.rank <= 4
                            ? "border-l-sky-400"
                            : "border-l-transparent",
                      )}
                    >
                      <td
                        className={cn(
                          "py-2.5 pl-3.5 pr-2 font-semibold",
                          r.rank <= 2 ? "text-live" : r.rank <= 4 ? "text-sky-400" : "text-muted-foreground",
                        )}
                      >
                        {r.rank}
                      </td>
                      <td className="px-2 py-2.5 font-medium">
                        <Link
                          href={`/teams/${encodeURIComponent(r.team_id)}`}
                          className="flex items-center gap-2 hover:text-live"
                        >
                          {r.team && <TeamLogo team={r.team} size={18} />}
                          <span>{r.team?.name ?? r.team_id}</span>
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-center text-foreground/70">{r.played}</td>
                      <td className="px-2 py-2.5 text-center text-foreground/70">{r.won}</td>
                      <td className="px-2 py-2.5 text-center text-foreground/70">{r.drawn}</td>
                      <td className="px-2 py-2.5 text-center text-foreground/70">{r.lost}</td>
                      <td className="px-2 py-2.5 text-center text-foreground/70">
                        {r.gd > 0 ? `+${r.gd}` : r.gd}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-bold text-foreground">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-border bg-background/40 px-4 py-2.5 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-live" /> Title race / UCL
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-sky-400" /> Top 4 / Europe
              </span>
            </div>
          </div>
        )
      ) : leaders.isPending ? (
        <Skeleton className="h-64 rounded-2xl bg-elevated" />
      ) : leaders.isError ? (
        <QueryError
          error={leaders.error}
          label="Leaderboard unavailable"
          onRetry={() => void leaders.refetch()}
        />
      ) : (
        <LeadersPanel
          rows={(tab === "scorers" ? leaders.data?.scorers : leaders.data?.assists) ?? []}
          unit={tab === "scorers" ? "Goals" : "Assist"}
        />
      )}
    </div>
  );
}

function LeadersPanel({ rows, unit }: { rows: PlayerStat[]; unit: string }) {
  if (rows.length === 0) {
    return (
      <EmptyBox
        icon={<Trophy className="size-6" />}
        title={`No data for ${unit.toLowerCase()}`}
        description="Rankings will appear once the season starts."
      />
    );
  }
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {unit} Leaderboard
          </h2>
          <span className="text-[10px] text-muted-foreground">Recharts • Top 5</span>
        </div>
        <LeadersChart data={rows} unit={unit} />
      </div>
      <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
        {rows.map((row, i) => (
          <div
            key={row.player_id}
            className="flex items-center justify-between px-4 py-3 transition-colors hover:bg-elevated/45"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "w-6 text-xs font-bold tabular-nums",
                  i === 0 ? "text-live" : "text-muted-foreground",
                )}
              >
                #{i + 1}
              </span>
              <span className="flex size-6 items-center justify-center rounded-full border border-border bg-elevated text-[9px] font-bold tabular-nums text-muted-foreground">
                {(row.team_name ?? "?").slice(0, 3).toUpperCase()}
              </span>
              <div className="min-w-0">
                <Link
                  href={`/players/${encodeURIComponent(row.player_id)}`}
                  className="block truncate text-xs font-semibold hover:text-live sm:text-sm"
                >
                  {row.player_name}
                </Link>
                <div className="truncate text-[11px] text-muted-foreground">
                  <Link href={`/teams/${encodeURIComponent(row.team_id)}`} className="hover:text-foreground">
                    {row.team_name ?? row.team_id}
                  </Link>
                </div>
              </div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-sm font-extrabold text-live">{row.value}</div>
              <div className="text-[10px] text-muted-foreground">{unit}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
