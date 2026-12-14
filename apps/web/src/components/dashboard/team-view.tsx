"use client";
import { PlayerPhoto } from "./player-photo";

import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TeamDetail } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyBox, FormBadges, QueryError, TeamLogo } from "./bits";
import { FDRChart, ProgressionChart } from "./charts";
import { useSquad, useTeam } from "./queries";
import { fdrClass, formatDateShort } from "./format";

export function TeamView({ id }: { id: string }) {
  const squad = useSquad(id);
  const { data, isPending, isError, error, refetch } = useTeam(id);

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-28 bg-elevated" />
        <Skeleton className="h-36 rounded-2xl bg-elevated" />
        <Skeleton className="h-56 rounded-2xl bg-elevated" />
      </div>
    );
  }
  if (isError || !data) {
    return <QueryError error={error} label="Team not found" onRetry={() => void refetch()} />;
  }

  const { team, league, fdr, progression } = data;
  const points = data.season_points ?? progression.at(-1)?.points;
  const leagueId = team.league_id ?? league?.id;

  return (
    <div className="space-y-4">
      <Link
        href="/matches"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back
      </Link>

      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.16),transparent_60%)]" />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <TeamLogo team={team} size={56} />
            <div>
              <h1 className="text-lg font-bold tracking-tight">{team.name}</h1>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {league?.flag} {league?.name ?? "Liga"}
                {leagueId ? (
                  <>
                    {" • "}
                    <Link
                      href={`/leagues/${encodeURIComponent(leagueId)}`}
                      className="font-medium text-foreground hover:text-live"
                    >
                      Standings
                    </Link>
                  </>
                ) : null}
              </div>
              {team.venue && (
                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="size-3.5" /> {team.venue}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <span className="text-[11px] text-muted-foreground">Last five</span>
            <FormBadges form={team.form_last5} />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Season Points Progression
          </h2>
          {points != null && (
            <span className="flex items-center gap-1 text-[11px] font-semibold tabular-nums text-live">
              <Trophy className="size-3.5" /> {points} pts
            </span>
          )}
        </div>
        {progression.length ? (
          <ProgressionChart data={progression} />
        ) : (
          <div className="py-8 text-center text-xs text-muted-foreground">
            Full match history is unavailable for this season.
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <CalendarDays className="size-3.5" /> Fixture Difficulty (Next {fdr.length})
          </h2>
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <span className="text-live">● Easy</span>
            <span className="text-amber-400">● Medium</span>
            <span className="text-rose-400">● Hard</span>
          </div>
        </div>
        {fdr.length === 0 ? (
          <EmptyBox
            icon={<CalendarDays className="size-6" />}
            title="No upcoming fixtures"
            description="Fixtures appear once the league releases its schedule."
          />
        ) : (
          <>
            <FDRChart fixtures={fdr} />
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {fdr.slice(0, 5).map((f) => (
                <Link
                  key={f.match_id}
                  href={`/matches/${encodeURIComponent(f.match_id)}`}
                  className={cn("rounded-xl border p-2 text-center transition-opacity hover:opacity-80", fdrClass(f.difficulty))}
                  title={`Difficulty ${f.difficulty}/5`}
                >
                  <div className="text-[11px] font-bold">{f.opponent.short_name || f.opponent.name}</div>
                  <div className="mt-0.5 text-[9px] tabular-nums opacity-80">
                    {formatDateShort(f.kickoff_at)}
                  </div>
                </Link>
              ))}
            </div>
            <div className="mt-3 divide-y divide-border/60">
              {fdr.map((f) => (
                <Link
                  key={f.match_id}
                  href={`/matches/${encodeURIComponent(f.match_id)}`}
                  className="flex items-center justify-between gap-2 py-2 text-xs transition-colors hover:text-live"
                >
                  <span className="flex items-center gap-2">
                    <TeamLogo team={f.opponent} size={18} />
                    <span className="font-medium">{f.opponent.name}</span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                    {formatDateShort(f.kickoff_at)}
                    <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", fdrClass(f.difficulty))}>
                      FDR {f.difficulty}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Squad {squad.data?.length ? `(${squad.data.length})` : ""}
        </h2>
        {squad.isPending ? (
          <Skeleton className="h-24" />
        ) : squad.data?.length ? (
          <div className="grid gap-x-6 sm:grid-cols-2">
            {squad.data.map((player) => (
              <Link key={player.id} href={"/players/" + encodeURIComponent(player.id)}
                className="flex items-center gap-3 border-t py-2 text-sm hover:text-live">
                <span className="w-6 text-right tabular-nums text-muted-foreground">{player.jersey_number || "–"}</span>
                <PlayerPhoto id={player.id} name={player.name} />
                <span className="min-w-0 flex-1 truncate">{player.name}</span>
                <span className="text-xs text-muted-foreground">{player.position}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Squad data is unavailable for this team.</p>
        )}
      </section>

      <div className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
        Team data updates automatically.{" "}
        <button
          type="button"
          onClick={() => { void refetch(); void squad.refetch(); }}
          className="font-semibold text-live hover:underline"
        >
          Refresh
        </button>
      </div>
    </div>
  );
}
