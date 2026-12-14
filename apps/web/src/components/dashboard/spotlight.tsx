"use client";
import { PlayerLink } from "./player-link";
import { MatchCalendar } from "./match-calendar";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Radio } from "lucide-react";
import type { Match } from "@/lib/types";
import { useUI } from "@/stores/ui";
import { useMatch, useTeam } from "./queries";
import { asStats, eventLabel, formatDayMonth, matchEvents, teamName, statusLabel } from "./format";
import { MatchTeamLogo, FormBadges } from "./bits";
import { MomentumStrip, useGoalFlash } from "./live-tracker";
import { PinButton, Score } from "./match-row";
import { AiSlot } from "./ai-slot";

function Countdown({ kickoff }: { kickoff: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.ceil((Date.parse(kickoff) - now) / 1000);
  if (left <= 0) return <span>Awaiting kick-off</span>;
  return (
    <span className="tabular-nums">
      Starts in{" "}
      {[Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")}
    </span>
  );
}
function TeamForm({ id }: { id: string }) {
  const { data } = useTeam(id);
  return data?.team?.form_last5 ? <FormBadges form={data.team.form_last5} /> : null;
}
export function Scoreboard({
  match: m,
  form = false,
  small = false,
}: {
  match: Match;
  form?: boolean;
  small?: boolean;
}) {
  const flash = useGoalFlash(m);
  function side(s: "home" | "away") {
    const id = s === "home" ? m.home_team_id : m.away_team_id;
    return (
      <Link
        href={"/teams/" + encodeURIComponent(id)}
        className="grid min-w-0 justify-items-center gap-1.5 text-center font-semibold hover:text-live"
      >
        <MatchTeamLogo match={m} side={s} size={small ? 30 : 46} />
        <span className={"max-w-full truncate " + (small ? "text-sm" : "text-sm sm:text-base")}>
          {teamName(m, s)}
        </span>
        {form && (
          <div className="hidden sm:block">
            <TeamForm id={id} />
          </div>
        )}
      </Link>
    );
  }
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      {side("home")}
      <div className="text-center">
        <div
          className={
            "flex justify-center rounded-xl font-extrabold tracking-tight " +
            (small ? "text-3xl" : "text-3xl sm:text-5xl") +
            (flash ? " event-flash" : "")
          }
        >
          <Score match={m} />
        </div>
        <div className="mt-1.5 text-xs font-semibold tabular-nums text-live">
          {m.status === "UPCOMING"
            ? formatDayMonth(m.kickoff_at) + " · "
            : m.status === "LIVE"
              ? "LIVE · "
              : ""}
          {statusLabel(m)}
        </div>
      </div>
      {side("away")}
    </div>
  );
}

export function Spotlight({ match, quick = false }: { match: Match; quick?: boolean }) {
  const { data } = useMatch(match.id);
  const m = data?.match ?? match;
  const spoiler = useUI((s) => s.spoilerFree);
  const hidden = spoiler && m.status === "FINISHED";
  const latest = data && matchEvents(data.events).at(-1);
  const stats = asStats(m);
  const upcoming = m.status === "UPCOMING";
  const href = "/matches/" + encodeURIComponent(m.id);
  return (
    <section
      className={
        quick
          ? "space-y-4"
          : "space-y-3 overflow-hidden rounded-2xl border border-live/20 bg-[radial-gradient(ellipse_at_top_right,#16483e,transparent_65%)] bg-card px-5 py-4"
      }
    >
      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
        <span className="flex items-center gap-2 text-live">
          <Radio size={16} />
          {quick ? "Quick view" : "Featured match"}
        </span>
        <span className="ml-auto truncate text-muted-foreground">{m.league?.name}</span>
        <PinButton id={m.id} />
      </div>
      <Scoreboard match={m} form={upcoming && !spoiler} />
      {upcoming ? (
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Countdown kickoff={m.kickoff_at} />
          {m.broadcast_label && <span>{m.broadcast_label}</span>}
        </div>
      ) : (
        !hidden && (
          <>
            {latest && (
              <p className="text-center text-sm">
                <strong className="text-live">{latest.minute}</strong> · {eventLabel(latest.event_type)} ·{" "}
                {latest.player_name ? <PlayerLink id={latest.player_id} name={latest.player_name} /> : teamName(m, latest.side)}
              </p>
            )}
            <MomentumStrip match={m} compact />
            {!!stats.length && (
              <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs">
                {stats.slice(0, m.status === "FINISHED" ? 3 : 1).map((s) => (
                  <div key={s.label} className="flex gap-3 tabular-nums">
                    <b>
                      {s.home}
                      {s.suffix}
                    </b>
                    <span className="text-muted-foreground">{s.label}</span>
                    <b>
                      {s.away}
                      {s.suffix}
                    </b>
                  </div>
                ))}
              </div>
            )}
            {m.status === "FINISHED" && m.player_of_match && (
              <p className="text-center text-sm">Player of the match · <PlayerLink name={m.player_of_match} id={data?.events.find((e) => e.player_name === m.player_of_match)?.player_id} /></p>
            )}
          </>
        )
      )}
      <div className="flex flex-wrap items-center justify-center gap-2 border-t pt-3 text-sm">
        <Link
          className="inline-flex items-center gap-2 rounded-xl bg-live px-4 py-2 font-bold text-primary-foreground hover:bg-emerald-300"
          href={href}
        >
          View match <ArrowUpRight size={16} />
        </Link>
        {upcoming && (
          <>
            <MatchCalendar match={m} />
            <Link className="tool" href={href + "?tab=h2h"}>
              H2H
            </Link>
          </>
        )}
        {!hidden && m.status !== "POSTPONED" && <AiSlot compact matchId={m.id} status={m.status} />}
      </div>
    </section>
  );
}
