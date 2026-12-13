"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useUI } from "@/stores/ui";
import { useDailyBrief, useStandings } from "./queries";
import { PinnedRail } from "./pinned";
import { Skeleton } from "@/components/ui/skeleton";

import { usePreferences, competitions } from "./preferences";
import { TeamLogo } from "./bits";

export function RightRail({ canUseAi }: { canUseAi: boolean }) {
  const league = usePreferences((s) => s.leagues[0]);
  const standings = useStandings(league ?? "");
  const spoilerFree = useUI((s) => s.spoilerFree);
  const { data: brief, isPending, isError, refetch } = useDailyBrief(canUseAi && !spoilerFree);

  return (
    <>
      <PinnedRail />

      {canUseAi && !spoilerFree && (
        <section className="rounded-2xl border border-ai/35 bg-gradient-to-br from-ai/10 to-ai-2/5 p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-ai" />
            <div>
              <div className="text-xs font-semibold text-violet-200">AI Daily Brief</div>
              <div className="text-[10px] text-violet-300/75">
                {brief?.date ? `Brief · ${brief.date}` : "Today’s highlights"}
              </div>
            </div>
          </div>
          {isPending ? (
            <div className="mt-3 space-y-2">
              <Skeleton className="h-3 w-full bg-ai/10" />
              <Skeleton className="h-3 w-4/5 bg-ai/10" />
              <Skeleton className="h-3 w-3/5 bg-ai/10" />
            </div>
          ) : isError ? (
            <button onClick={() => refetch()} className="mt-3 text-xs text-muted-foreground">
              Daily brief unavailable. Retry
            </button>
          ) : brief?.briefs?.length ? (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-foreground/95">
              {brief.briefs.slice(0, 3).map((b) => (
                <li key={b.team_id} className="flex gap-2">
                  <span className="mt-0.5 text-ai">•</span>
                  <span>
                    <strong className="font-semibold">{b.team_name}:</strong> {b.content}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Follow your favourite teams to get a daily briefing.
            </p>
          )}
        </section>
      )}
      {league && !spoilerFree && !!standings.data?.rows?.length && (
        <section className="rounded-2xl border bg-card p-4">
          <Link
            className="mb-4 flex items-center justify-between text-sm font-semibold hover:text-live"
            href={"/leagues/" + league}
          >
            {standings.data.league?.name ?? competitions.find((l) => l.id === league)?.label} ↗
          </Link>
          <div className="mb-2 flex justify-between text-xs text-muted-foreground">
            <span>Standings</span>
            <span>Pts</span>
          </div>
          {standings.data.rows.slice(0, 5).map((r) => (
            <Link
              className="flex items-center gap-2 border-t py-3 text-sm hover:text-live"
              key={r.team_id}
              href={"/teams/" + encodeURIComponent(r.team_id)}
            >
              <span className="w-4 text-xs text-muted-foreground">{r.rank}</span>
              <TeamLogo team={r.team} size={19} />
              <span className="mr-auto truncate">{r.team?.name ?? r.team_id}</span>
              <b>{r.points}</b>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}
