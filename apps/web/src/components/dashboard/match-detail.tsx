"use client";
import { PlayerLink } from "./player-link";
import { PlayerPhoto } from "./player-photo";
import { MatchCalendar } from "./match-calendar";
import { useEffect, useState, useRef, useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, PlayCircle, Sparkles, Users } from "lucide-react";
import type { MatchDetail, MatchEvent } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyBox, FormBadges, LoadingBlock, QueryError, TeamLogo } from "./bits";
import { AiSlot } from "./ai-slot";
import { MomentumStrip } from "./live-tracker";
import { useMatch, useTeam, usePlayer } from "./queries";
import {
  asLineups,
  asMomentum,
  asStats,
  eventIcon,
  eventLabel,
  matchEvents,
  teamName,
  teamShort,
  statusLabel,
  formatDayMonth,
  type LineupPlayer,
} from "./format";
import { Scoreboard } from "./spotlight";
import { Score, PinButton } from "./match-row";
import { useSnapshot, LastUpdate } from "./match-stream";

const tabs = ["Overview", "Lineups", "Stats", "Timeline", "H2H", "Highlights"];
export function MatchDetailView({ id }: { id: string }) {
  const query = useMatch(id);
  const saved = useSnapshot("detail:" + id, query.data, query.dataUpdatedAt);
  const failed = query.isError || query.isPaused;
  const detail = query.data ?? (failed ? saved?.data : undefined);
  if (!detail)
    return failed ? (
      <QueryError label="Unable to load match" error={query.error} onRetry={() => query.refetch()} />
    ) : (
      <LoadingBlock rows={5} />
    );
  return (
    <div className="space-y-4">
      {failed && <LastUpdate time={query.dataUpdatedAt || saved!.updated} retry={() => query.refetch()} />}
      <MatchContent key={id} detail={detail} />
    </div>
  );
}

function MatchContent({ detail }: { detail: MatchDetail }) {
  const { match: m } = detail;
  const [tab, setTab] = useState("Overview");
  const [mini, setMini] = useState(false);
  const [minute, setMinute] = useState("");
  const header = useRef<HTMLElement>(null);
  const spoiler = useUI((s) => s.spoilerFree);
  const toggle = useUI((s) => s.toggleSpoiler);
  const open = useUI((s) => s.openCommand);
  const hidden = spoiler && m.status === "FINISHED";
  const events = matchEvents(detail.events);
  const scorers = events.filter((e) => ["goal", "own_goal"].includes(e.event_type));
  useEffect(() => {
    if (new URLSearchParams(location.search).get("tab") === "h2h") setTab("H2H");
    const observer = new IntersectionObserver(([e]) => setMini(e.boundingClientRect.bottom <= 64), {
      rootMargin: "-64px 0px 0px",
    });
    if (header.current) observer.observe(header.current);
    return () => observer.disconnect();
  }, []);
  function explore(label: string) {
    setMinute(label);
  }
  return (
    <>
      <div className="flex justify-between text-sm text-muted-foreground">
        <Link className="flex items-center gap-2 hover:text-live" href="/matches">
          <ArrowLeft size={15} /> Fixtures
        </Link>
        <Link href={"/leagues/" + encodeURIComponent(m.league_id)} className="hover:text-live">
          {m.league?.name || m.league_id} ↗
        </Link>
      </div>
      <section ref={header} className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
        <div className="flex items-center gap-2 text-xs">
          <span className="mr-auto font-medium text-muted-foreground">{m.stadium || "Match centre"}</span>
          <PinButton id={m.id} />
          <MatchCalendar match={m} compact />
        </div>
        <Scoreboard match={m} form={m.status === "UPCOMING"} />
        {!hidden && !!scorers.length && (
          <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground">
            {["home", "away"].map((side) => (
              <div key={side} className="space-y-1 text-center">
                {scorers
                  .filter((e) => e.side === side)
                  .map((e) => (
                    <p key={e.id} className="flex items-center justify-center gap-1">
                      {e.player_name && <PlayerPhoto id={e.player_id} name={e.player_name} size={20} />}
                      {e.player_name ? <PlayerLink id={e.player_id} name={e.player_name} /> : "Goal"} {e.minute}
                    </p>
                  ))}
              </div>
            ))}
          </div>
        )}
        {(m.broadcast_label || m.referee) && (
          <div className="flex flex-wrap justify-center gap-4 border-t pt-4 text-xs text-muted-foreground">
            {m.broadcast_label && <span>{m.broadcast_label}</span>}
            {m.referee && <span>Referee · {m.referee}</span>}
          </div>
        )}
      </section>
      {hidden ? (
        <div className="rounded-2xl border bg-card p-6 text-center">
          <p>Final score and match events hidden</p>
          <button className="tool mt-4" onClick={toggle}>
            Turn off spoiler-free mode
          </button>
        </div>
      ) : (
        <>
          {m.status !== "POSTPONED" && <AiSlot matchId={m.id} status={m.status} />}
          <div className="sticky top-16 z-20 bg-background/95 pt-2 backdrop-blur">
            {mini && (
              <button
                onClick={() => header.current?.scrollIntoView({ block: "center" })}
                className="flex w-full items-center justify-center gap-4 py-2 text-sm font-bold"
              >
                {teamShort(m, "home")}
                <Score match={m} />
                {teamShort(m, "away")}
                <span className="text-xs text-live">{statusLabel(m)}</span>
              </button>
            )}
            <Tabs
              value={tab}
              onValueChange={(value) => {
                setMinute("");
                setTab(value);
                if (mini) header.current?.scrollIntoView({ block: "center" });
              }}
            >
              <TabsList variant="line" className="no-scrollbar w-full justify-start overflow-x-auto pb-1">
                {tabs.map((t) => (
                  <TabsTrigger key={t} value={t} className="shrink-0 px-3 text-sm">
                    {t}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          {tab === "Overview" && (
            <div className="space-y-4">
              {!!asMomentum(m.momentum).length && (
                <section className="rounded-2xl border bg-card p-5">
                  <MomentumStrip match={m} onMinute={explore} />
                  <p className="mt-2 text-xs text-muted-foreground">Select a bar to see nearby events.</p>
                </section>
              )}
              <TimelineCard events={events} minute={minute} reset={() => setMinute("")} />
              {!!asStats(m).length && <StatsTab detail={detail} />}
              <button
                className="tool w-full"
                onClick={() =>
                  open(
                    "ai",
                    "Which moments matter most in " +
                      teamName(m, "home") +
                      " vs " +
                      teamName(m, "away") +
                      "?",
                  )
                }
              >
                <Sparkles />
                Ask AI about this match
              </button>
            </div>
          )}
          {tab === "Timeline" && <TimelineCard events={events} />}
          {tab === "Lineups" && <LineupsTab detail={detail} />}
          {tab === "Stats" && <StatsTab detail={detail} />}
          {tab === "H2H" &&
            (spoiler ? (
              <p className="p-4 text-sm text-muted-foreground">
                Previous results are hidden in spoiler-free mode.
              </p>
            ) : (
              <H2HTab detail={detail} />
            ))}
          {tab === "Highlights" && <HighlightsTab detail={detail} />}
        </>
      )}
    </>
  );
}

function TimelineCard({
  events,
  minute,
  reset,
}: {
  events: MatchEvent[];
  minute?: string;
  reset?: () => void;
}) {
  const rows = minute ? events.filter((e) => Math.abs(parseInt(e.minute) - parseInt(minute)) <= 5) : events;
  return (
    <section id="match-timeline" className="scroll-mt-44 rounded-2xl border bg-card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">Match timeline</h3>
        {minute && (
          <button className="text-xs text-live" onClick={reset}>
            Near {minute} · Show all
          </button>
        )}
      </div>
      {!rows.length && (
        <p className="text-sm text-muted-foreground">
          {minute ? "No events within five minutes." : "No match events reported yet."}
        </p>
      )}
      {rows.map((e) => (
        <div key={e.id} className="grid grid-cols-[1fr_56px_1fr] items-center gap-2 border-t py-3 text-sm">
          <div className="col-start-2 row-start-1 text-center text-xs tabular-nums text-live">
            {e.minute}
            <div>{eventIcon(e.event_type)}</div>
          </div>
          <div className={cn("row-start-1", e.side === "home" ? "col-start-1 text-right" : "col-start-3")}>
            <strong className={cn("inline-flex items-center gap-1", e.side === "home" && "flex-row-reverse")}>
              {e.player_name && <PlayerPhoto id={e.player_id} name={e.player_name} size={22} />}
              {e.player_name ? <PlayerLink id={e.player_id} name={e.player_name} /> : eventLabel(e.event_type)}
            </strong>
            <div className="text-xs text-muted-foreground">{e.detail || eventLabel(e.event_type)}</div>
          </div>
        </div>
      ))}
    </section>
  );
}

function LineupNode({ player, away = false }: { player: LineupPlayer; away?: boolean }) {
  const [active, setActive] = useState(false);
  const query = usePlayer(active ? (player.id ?? "") : "");
  const stats = query.data?.player;
  const positioned = player.x != null && player.y != null;
  const contents = (
    <>
      <span
        className={cn(
          "relative grid shrink-0 place-items-center rounded-full border bg-background",
          away ? "border-sky-400" : "border-live",
        )}
      >
        <PlayerPhoto id={player.id} name={player.name} />
        {player.num && (
          <span className="absolute -right-1 -bottom-1 rounded-full bg-background px-1 text-[10px] font-bold">
            {player.num}
          </span>
        )}
      </span>
      <span className={positioned ? "rounded bg-background/90 p-1 text-xs" : "min-w-0 truncate text-sm"}>
        {player.name}
      </span>
      {active && player.id && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-20 w-36 -translate-x-1/2 rounded-lg border bg-background p-2 text-center text-xs shadow-xl"
        >
          {stats
            ? stats.position + " · " + stats.goals + " goals · " + stats.assists + " assists"
            : query.isPending
              ? "Loading…"
              : "Stats unavailable"}
        </span>
      )}
    </>
  );
  const props = {
    className: cn(
      "flex items-center gap-2 hover:z-20 focus:z-20",
      positioned ? "absolute -translate-x-1/2 -translate-y-1/2 flex-col gap-0.5" : "relative py-2",
    ),
    style: positioned ? { left: player.x + "%", top: player.y + "%" } : undefined,
  };
  return player.id ? (
    <Link
      {...props}
      onMouseEnter={() => setActive(true)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      onMouseLeave={() => setActive(false)}
      href={"/players/" + encodeURIComponent(player.id)}
    >
      {contents}
    </Link>
  ) : (
    <button type="button" {...props} onClick={() => useUI.getState().openCommand("search", player.name)}>{contents}</button>
  );
}
function LineupsTab({ detail }: { detail: MatchDetail }) {
  const lineups = useMemo(() => asLineups(detail.match.lineups), [detail.match.lineups]);
  if (!lineups) {
    return (
      <EmptyBox
        icon={<Users className="size-7" />}
        title="Waiting for official line-ups"
        description="Line-ups usually arrive an hour before kick-off."
      />
    );
  }
  const { homeXI = [], awayXI = [] } = lineups;
  if ([...homeXI, ...awayXI].some((p) => p.x == null || p.y == null))
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {[homeXI, awayXI].map((players, i) => (
          <section key={i} className="min-w-0 rounded-2xl border bg-card p-4">
            <h3 className="mb-3 text-sm font-bold">{teamName(detail.match, i ? "away" : "home")} · Squad</h3>
            {players.map((p, j) => (
              <div className="flex items-center justify-between gap-1 border-t" key={j}>
                <LineupNode player={p} away={i === 1} />
                <span className="text-xs text-muted-foreground">
                  {p.position} {p.starter ? "· XI" : ""}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    );
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">
          {detail.match.home_team?.short_name ?? "Home"} ({lineups.homeFormation ?? "—"})
        </span>
        <span className="text-[11px] text-muted-foreground">Tap a player for their profile</span>
        <span className="font-semibold">
          {detail.match.away_team?.short_name ?? "Away"} ({lineups.awayFormation ?? "—"})
        </span>
      </div>
      <div
        className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-live/25 sm:h-[460px]"
        style={{
          background: "linear-gradient(180deg,#0d3b26 0%,#0f462d 25%,#0c3824 50%,#0f462d 75%,#0d3b26 100%)",
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/20" />
        <div className="absolute left-1/2 top-1/2 size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20" />
        <div className="absolute left-1/2 top-0 h-14 w-40 -translate-x-1/2 border-x border-b border-white/20" />
        <div className="absolute bottom-0 left-1/2 h-14 w-40 -translate-x-1/2 border-x border-t border-white/20" />
        {awayXI.map((p, i) => (
          <LineupNode key={`away-${i}`} player={p} away />
        ))}
        {homeXI.map((p, i) => (
          <LineupNode key={`home-${i}`} player={p} />
        ))}
      </div>
    </div>
  );
}

function StatsTab({ detail }: { detail: MatchDetail }) {
  const rows = useMemo(() => asStats(detail.match), [detail.match]);
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Team Statistics
      </h3>
      {rows.length === 0 ? (
        <div className="py-5 text-center text-xs text-muted-foreground">
          Stats will appear once the match begins.
        </div>
      ) : (
        rows.map((st) => {
          const sum = st.home + st.away;
          const hPct = sum ? Math.round((st.home / sum) * 100) : 50;
          return (
            <div key={st.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className={cn("font-bold", st.home >= st.away ? "text-live" : "text-foreground/80")}>
                  {st.home}
                  {st.suffix ?? ""}
                </span>
                <span className="text-muted-foreground">{st.label}</span>
                <span className={cn("font-bold", st.away > st.home ? "text-live" : "text-foreground/80")}>
                  {st.away}
                  {st.suffix ?? ""}
                </span>
              </div>
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-elevated">
                <div style={{ width: `${hPct}%` }} className="rounded-l-full bg-live" />
                <div style={{ width: `${100 - hPct}%` }} className="rounded-r-full bg-sky-500" />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function H2HTab({ detail }: { detail: MatchDetail }) {
  const home = useTeam(detail.match.home_team_id);
  const away = useTeam(detail.match.away_team_id);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Last five matches
        </h3>
        <div className="space-y-3">
          {[
            { team: detail.match.home_team, data: home.data, failed: home.isError },
            { team: detail.match.away_team, data: away.data, failed: away.isError },
          ].map((row, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold">
                <TeamLogo team={row.team} size={22} />
                {row.team?.name ?? "-"}
              </span>
              {row.data ? (
                <FormBadges form={row.data.team.form_last5} />
              ) : (
                <span className="text-[10px] text-muted-foreground">
                  {row.failed ? "Form unavailable" : "Loading form…"}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Head-to-Head
        </h3>
        {detail.meetings?.length ? (
          <div>
            {detail.meetings.map((row) => (
              <Link
                className="flex flex-wrap justify-between gap-2 border-t py-3 text-sm"
                key={row.id}
                href={"/matches/" + encodeURIComponent(row.id)}
              >
                <span className="text-muted-foreground">
                  {new Date(row.kickoff_at).toLocaleDateString("en-GB")}
                </span>
                {row.home_name} {row.home_score} – {row.away_score} {row.away_name}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No previous meetings on record.</p>
        )}
        <Link
          href={`/leagues/${encodeURIComponent(detail.match.league_id)}`}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-live hover:underline"
        >
          View league standings <ChevronRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

function HighlightsTab({ detail }: { detail: MatchDetail }) {
  const home = teamName(detail.match, "home");
  const away = teamName(detail.match, "away");
  const query = encodeURIComponent(`${home} vs ${away} highlights`);
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Official Video Highlights
      </h3>
      <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-border bg-elevated p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
            <PlayCircle className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold text-foreground">
              {home} vs {away} • Key Moments
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Find official match clips on YouTube.
            </div>
          </div>
        </div>
        <a
          href={`https://www.youtube.com/results?search_query=${query}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
        >
          Find highlights
        </a>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {detail.match.status === "UPCOMING"
          ? "Highlights are available after full-time."
          : "Search for clips on the league’s official channel."}
      </p>
    </div>
  );
}
