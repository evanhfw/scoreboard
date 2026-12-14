"use client";
import { PlayerPhoto } from "./player-photo";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Plus, Search, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyBox, QueryError, TeamLogo } from "./bits";
import { LeadersChart } from "./charts";
import { useLeagueCatalog, useLeaders, useStandings, useToggleLeague } from "./queries";
import type { PlayerStat } from "@/lib/types";

import {
  competitions as LEAGUES,
  resolveLeagueFlag,
  resolveLeagueName,
  TOP_12_LEAGUES,
  usePreferences,
} from "./preferences";

export function LeagueView({ id }: { id: string }) {
  const router = useRouter();
  const catalog = useLeagueCatalog();
  const standings = useStandings(id);
  const leaders = useLeaders(id);
  const [tab, setTab] = useState<"standings" | "scorers" | "assists">("standings");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const { leagues } = usePreferences();
  const toggleLeague = useToggleLeague();

  const leagueName = resolveLeagueName(id, catalog.data, standings.data?.league?.name);
  const leagueFlag = resolveLeagueFlag(id, catalog.data);
  const isFollowing = leagues.includes(id);

  const quickPills = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; label: string; flag: string }[] = [];
    for (const lid of leagues) {
      if (seen.has(lid)) continue;
      seen.add(lid);
      out.push({
        id: lid,
        label: resolveLeagueName(lid, catalog.data),
        flag: resolveLeagueFlag(lid, catalog.data),
      });
    }
    for (const c of TOP_12_LEAGUES) {
      if (out.length >= 6) break;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ id: c.id, label: c.label, flag: c.flag });
    }
    return out;
  }, [leagues, catalog.data]);

  const pickerGroups = useMemo(() => {
    const merged = new Map<string, { id: string; label: string; flag: string }>();
    for (const c of LEAGUES) {
      merged.set(c.id, { id: c.id, label: c.label, flag: c.flag });
    }
    for (const item of catalog.data ?? []) {
      if (!merged.has(item.id)) {
        merged.set(item.id, {
          id: item.id,
          label: resolveLeagueName(item.id, catalog.data, item.name),
          flag: resolveLeagueFlag(item.id, catalog.data, item.flag),
        });
      }
    }
    const q = pickerQuery.trim().toLowerCase();
    if (q) {
      return {
        searching: true,
        results: Array.from(merged.values()).filter((l) => l.label.toLowerCase().includes(q)),
        following: [] as { id: string; label: string; flag: string }[],
        popular: [] as { id: string; label: string; flag: string }[],
      };
    }
    const following = leagues.map((lid) => ({
      id: lid,
      label: resolveLeagueName(lid, catalog.data),
      flag: resolveLeagueFlag(lid, catalog.data),
    }));
    const followedSet = new Set(leagues);
    const popular = LEAGUES.filter((c) => !followedSet.has(c.id)).map((c) => ({
      id: c.id,
      label: c.label,
      flag: c.flag,
    }));
    return { searching: false, results: [], following, popular };
  }, [pickerQuery, catalog.data, leagues]);

  const selectLeague = (targetId: string) => {
    setPickerOpen(false);
    setPickerQuery("");
    router.push("/leagues/" + encodeURIComponent(targetId));
  };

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
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="All competitions"
                aria-expanded={pickerOpen}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-elevated"
              >
                <span>{leagueFlag}</span>
                <span className="max-w-44 truncate">{leagueName}</span>
                <ChevronDown size={14} className="text-muted-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-2">
              <div className="relative mb-2">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  aria-label="Search competitions"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search competitions…"
                  className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-live"
                />
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                {pickerGroups.searching ? (
                  pickerGroups.results.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      No competitions found.
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {pickerGroups.results.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => selectLeague(l.id)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-elevated",
                            l.id === id && "bg-live/12 font-semibold text-live",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span>{l.flag}</span>
                            <span className="truncate">{l.label}</span>
                          </span>
                          {l.id === id && <Check size={13} className="shrink-0 text-live" />}
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  <>
                    {pickerGroups.following.length > 0 && (
                      <div>
                        <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Following
                        </p>
                        <div className="space-y-0.5">
                          {pickerGroups.following.map((l) => (
                            <button
                              key={l.id}
                              type="button"
                              onClick={() => selectLeague(l.id)}
                              className={cn(
                                "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-elevated",
                                l.id === id && "bg-live/12 font-semibold text-live",
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span>{l.flag}</span>
                                <span className="truncate">{l.label}</span>
                              </span>
                              {l.id === id && <Check size={13} className="shrink-0 text-live" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Popular
                      </p>
                      <div className="space-y-0.5">
                        {pickerGroups.popular.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => selectLeague(l.id)}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-elevated",
                              l.id === id && "bg-live/12 font-semibold text-live",
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span>{l.flag}</span>
                              <span className="truncate">{l.label}</span>
                            </span>
                            {l.id === id && <Check size={13} className="shrink-0 text-live" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>
          {quickPills.map((l) => (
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
              <PlayerPhoto id={row.player_id} name={row.player_name} size={24} />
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
