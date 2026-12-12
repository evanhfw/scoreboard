"use client";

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
        label="Pemain tidak ditemukan"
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
        <ArrowLeft className="size-4" /> Kembali ke {team?.name ?? "Tim"}
      </Link>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-4">
          <div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-elevated text-xl font-extrabold tabular-nums text-live">
            #{p.jersey_number}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight">{p.name}</h1>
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
            { label: "Goals", val: p.goals },
            { label: "Assists", val: p.assists },
            { label: "Metrics /90", val: per90Entries.length },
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
            Skala indeks 0–100 dari statistik musim berjalan
          </p>
        </div>

        <div className="relative">
          {compareId ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-ai/30 bg-ai/10 px-3 py-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 text-violet-200">
                <Sparkles className="size-3.5 text-ai" />
                <span className="truncate">
                  Membandingkan dengan {compareData?.player.name ?? "memuat..."}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setCompareId(null)}
                className="rounded p-1 text-violet-300 hover:bg-ai/20 hover:text-white"
                aria-label="Hentikan perbandingan"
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
                  placeholder="Bandingkan dengan pemain lain..."
                  className="bg-elevated pl-8"
                />
              </div>
              {compareQuery.trim().length > 0 && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
                  {search.isPending ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">Mencari...</div>
                  ) : playerResults.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      Tidak ada pemain ditemukan.
                    </div>
                  ) : (
                    playerResults.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setCompareId(r.id);
                          setCompareQuery("");
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-elevated"
                      >
                        <span className="truncate font-medium">{r.label}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {r.sublabel}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <PlayerRadarChart
          primary={radar}
          primaryName={p.name.split(" ")[0]}
          compare={compareData?.radar}
          compareName={compareData?.player.name.split(" ")[0]}
        />
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Per 90 Metrics
        </h2>
        {per90Entries.length === 0 ? (
          <div className="py-3 text-center text-xs text-muted-foreground">
            Metrik per-90 belum tersedia untuk pemain ini.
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
        Radar dan per-90 dihitung dari snapshot Postgres terbaru.
      </p>
    </div>
  );
}
