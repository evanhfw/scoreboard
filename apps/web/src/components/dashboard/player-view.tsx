"use client";
import { isDemoMode } from "@/lib/api";
import { PlayerLink } from "./player-link";
import { PlayerPhoto } from "./player-photo";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Sparkles, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { QueryError, TeamLogo } from "./bits";
import { PlayerRadarChart } from "./charts";
import { usePlayer, useSearch } from "./queries";

function num(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "–";
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function PlayerView({ id }: { id: string }) {
  const player = usePlayer(id);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [compareQuery, setCompareQuery] = useState("");
  const compare = usePlayer(compareId ?? "");
  const search = useSearch(compareQuery, 6);

  if (player.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 rounded-2xl bg-elevated" />
        <Skeleton className="h-72 rounded-2xl bg-elevated" />
      </div>
    );
  }
  if (player.isError || !player.data) {
    return (
      <QueryError
        error={player.error}
        label="Player not found"
        onRetry={() => void player.refetch()}
      />
    );
  }

  const { player: p, team, radar, per90 } = player.data;
  const per90Entries = Object.entries(per90 ?? {});
  const playerResults = (search.data ?? []).filter((r) => r.type === "player" && r.id !== p.id);
  const compareData = compare.data;

  return (
    <div className="space-y-4">
      <Link
        href={`/teams/${encodeURIComponent(p.team_id)}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to {team?.name ?? "Team"}
      </Link>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-4">
          <PlayerPhoto id={p.id} name={p.name} size={64} />
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight"><PlayerLink id={p.id} name={p.name} /> {p.jersey_number > 0 && <span className="text-sm text-live">#{p.jersey_number}</span>}</h1>
            {team && (
              <Link
                href={`/teams/${encodeURIComponent(team.id)}`}
                className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-foreground/80 hover:text-live"
              >
                <TeamLogo team={team} size={16} /> {team.name}
              </Link>
            )}
            <div className="mt-1 text-[11px] text-muted-foreground">{p.position}</div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          {[
            { label: "Goals", val: isDemoMode ? p.goals : radar.find((m) => m.metric === "Goals")?.value ?? "–" },
            { label: "Assists", val: isDemoMode ? p.assists : radar.find((m) => m.metric === "Assists")?.value ?? "–" },
            { label: "Minutes", val: player.data.minutes ?? "–" },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-border bg-elevated/70 p-3 text-center">
              <div className="text-lg font-extrabold tabular-nums text-foreground">{kpi.val}</div>
              <div className="mt-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                {kpi.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Player Analytics Radar
          </h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {isDemoMode ? "Demo ratings on a 0–100 scale" : (player.data.season || "Season") + " · Available totals"}
          </p>
        </div>

        <div className="relative">
          {compareId ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-ai/30 bg-ai/10 px-3 py-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 text-violet-200">
                <Sparkles className="size-3.5 text-ai" />
                <span className="truncate">
                  Comparing with {compareData ? <PlayerLink id={compareData.player.id} name={compareData.player.name} /> : "loading…"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setCompareId(null)}
                className="rounded p-1 text-violet-300 hover:bg-ai/20 hover:text-white"
                aria-label="Stop comparing"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={compareQuery}
                  onChange={(e) => setCompareQuery(e.target.value)}
                  placeholder="Compare with another player…"
                  className="bg-elevated pl-8"
                />
              </div>
              {compareQuery.trim().length > 0 && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
                  {search.isPending ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">Searching…</div>
                  ) : playerResults.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      No players found.
                    </div>
                  ) : (
                    playerResults.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-elevated">
                        <PlayerLink id={r.id} name={r.label} />
                        <button
                          type="button"
                          onClick={() => {
                            setCompareId(r.id);
                            setCompareQuery("");
                          }}
                          className="shrink-0 text-live"
                        >
                          Compare ·{" "}
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {r.sublabel}
                          </span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <PlayerRadarChart
          primary={radar}
          primaryId={p.id}
          compareId={compareData?.player.id}
          primaryName={p.name.split(" ")[0]}
          compare={compareData?.radar}
          compareName={compareData?.player.name.split(" ")[0]}
        />
        <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          {radar.map(({ metric, value }) => (
            <div key={metric} className="flex justify-between gap-2 rounded-lg bg-elevated px-3 py-2">
              <dt className="text-muted-foreground">{metric}</dt>
              <dd className="font-bold tabular-nums">{num(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Per 90 Metrics
        </h2>
        {per90Entries.length === 0 ? (
          <div className="py-3 text-center text-xs text-muted-foreground">
            Per-90 stats require reported minutes and season totals.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {per90Entries.map(([key, value]) => (
              <div key={key} className="rounded-xl border border-border bg-elevated/60 px-3 py-2">
                <div className="text-sm font-bold tabular-nums text-foreground">{num(value)}</div>
                <div className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">
                  {key.replaceAll("_", " ")}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="text-center text-[11px] text-muted-foreground">
        Only reported metrics are shown. Shot assists are passes that directly lead to a shot.
      </p>
    </div>
  );
}
