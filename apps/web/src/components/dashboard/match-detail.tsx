"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  MapPin,
  Pin,
  PinOff,
  PlayCircle,
  Sparkles,
  Tv,
  UserRound,
  Users,
} from "lucide-react";
import { subscribeSSE } from "@/lib/api";
import type { MatchDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyBox, FormBadges, LiveDot, MatchTeamLogo, QueryError, TeamLogo } from "./bits";
import { MomentumChart } from "./charts";
import { AiSlot } from "./ai-slot";
import { LiveTracker, ScorePulse } from "./live-tracker";
import { useMatch, usePinToggle, useTeam } from "./queries";
import {
  asLineups,
  asMomentum,
  asStats,
  eventIcon,
  formatDateShortWIB,
  formatDayMonthWIB,
  formatTimeWIB,
  momentumFromEvents,
  parseSSEEvent,
  parseSSEState,
  teamName,
} from "./format";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "lineups", label: "Lineups" },
  { id: "stats", label: "Stats" },
  { id: "h2h", label: "H2H & Form" },
  { id: "highlights", label: "Highlights" },
];

export function MatchDetailView({ id }: { id: string }) {
  const { data: detail, isPending, isError, error, refetch } = useMatch(id);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("overview");
  const [flash, setFlash] = useState(false);
  const [goalBadge, setGoalBadge] = useState<{ player: string; minute: string } | null>(null);
  const lastScore = useRef<string | null>(null);
  const pinned = useUI((s) => s.pinned.includes(id));
  const spoilerFree = useUI((s) => s.spoilerFree);
  const togglePin = usePinToggle();

  useEffect(() => {
    return subscribeSSE(`/api/v1/stream/matches?ids=${encodeURIComponent(id)}`, {
      state: (raw) => {
        const state = parseSSEState(raw);
        if (!state || state.match_id !== id) return;
        queryClient.setQueryData<MatchDetail>(["match", id], (old) =>
          old
            ? {
                ...old,
                match: {
                  ...old.match,
                  home_score: state.home_score,
                  away_score: state.away_score,
                  minute: state.minute ?? old.match.minute,
                  status: state.status ?? old.match.status,
                },
              }
            : old,
        );
      },
      match: (raw) => {
        const event = parseSSEEvent(raw);
        if (!event || event.match_id !== id) return;
        queryClient.setQueryData<MatchDetail>(["match", id], (old) => {
          if (!old) return old;
          const match = {
            ...old.match,
            home_score: event.home_score,
            away_score: event.away_score,
            minute: event.minute ?? old.match.minute,
          };
          if (!event.event_type) return { ...old, match };
          const eventId = event.event_id ?? `${event.minute ?? ""}-${event.event_type}-${event.player_name ?? ""}`;
          const exists = old.events.some((e) => e.id === eventId);
          return {
            match,
            events: exists
              ? old.events
              : [
                  ...old.events,
                  {
                    id: eventId,
                    match_id: id,
                    minute: event.minute ?? "",
                    event_type: event.event_type,
                    side: event.side ?? "home",
                    player_id: "",
                    player_name: event.player_name ?? "",
                    detail: event.detail ?? "",
                  },
                ],
          };
        });
      },
    });
  }, [id, queryClient]);

  useEffect(() => {
    if (!detail) return;
    const key = `${detail.match.home_score}-${detail.match.away_score}`;
    if (lastScore.current === null) {
      lastScore.current = key;
      return;
    }
    if (lastScore.current !== key) {
      lastScore.current = key;
      const latestGoal = [...detail.events]
        .reverse()
        .find((e) => e.event_type === "goal" || e.event_type === "penalty" || e.event_type === "own_goal");
      setGoalBadge({
        player: latestGoal?.player_name || "Skor berubah",
        minute: latestGoal?.minute || detail.match.minute || "",
      });
      setFlash(true);
      const t1 = window.setTimeout(() => setFlash(false), 2600);
      const t2 = window.setTimeout(() => setGoalBadge(null), 8000);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [detail]);

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-40 bg-elevated" />
        <Skeleton className="h-48 rounded-2xl bg-elevated" />
        <Skeleton className="h-9 w-full rounded-xl bg-elevated" />
        <Skeleton className="h-64 rounded-2xl bg-elevated" />
      </div>
    );
  }

  if (isError || !detail) {
    return <QueryError error={error} label="Detail match tidak ditemukan" onRetry={() => void refetch()} />;
  }

  const { match, events } = detail;
  const isLive = match.status === "LIVE";
  const isFinished = match.status === "FINISHED";
  const leagueHref = `/leagues/${encodeURIComponent(match.league_id)}`;
  const broadcast = match.broadcast_label ?? match.league?.broadcast_label;
  const scoreText =
    match.status === "UPCOMING"
      ? "VS"
      : spoilerFree && isFinished
        ? "•• - ••"
        : `${match.home_score} - ${match.away_score}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Kembali ke Jadwal
        </Link>
        <Link href={leagueHref} className="text-xs text-muted-foreground hover:text-foreground">
          {match.league?.flag} {match.league?.name ?? match.league_id}
        </Link>
      </div>

      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5">
        {goalBadge && (
          <div className="mb-3 flex animate-in items-center justify-between gap-2 rounded-xl border border-live/40 bg-live/15 px-3 py-2 fade-in slide-in-from-top-2">
            <span className="flex items-center gap-2 text-xs font-bold text-live">
              ⚽ Gol! {goalBadge.player}
            </span>
            <span className="rounded-full border border-live/30 bg-background/60 px-2 py-0.5 text-[11px] font-bold tabular-nums text-live">
              {goalBadge.minute}
            </span>
          </div>
        )}

        <div className="mb-4 flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
              isLive
                ? "border border-live/30 bg-live/15 text-live"
                : "border border-border bg-elevated text-foreground",
            )}
          >
            {isLive && <LiveDot />}
            {isLive
              ? `LIVE ${match.minute}`
              : isFinished
                ? "FT"
                : match.status === "POSTPONED"
                  ? "Ditunda"
                  : `${formatDayMonthWIB(match.kickoff_at)} • ${formatTimeWIB(match.kickoff_at)} WIB`}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant={pinned ? "secondary" : "outline"}
              size="sm"
              onClick={() => togglePin(match.id)}
              className={cn(pinned && "border-live/40 bg-live/15 text-live")}
            >
              {pinned ? <PinOff /> : <Pin />}
              <span className="hidden sm:inline">{pinned ? "Pinned" : "Pin Match"}</span>
            </Button>
            <Button asChild variant="outline" size="sm" title="Export ke kalender (.ics)">
              <a href={`/api/v1/matches/${encodeURIComponent(match.id)}/ics`}>
                <CalendarPlus className="text-live" />
                <span className="hidden sm:inline">.ics</span>
              </a>
            </Button>
          </div>
        </div>

        <div className="my-2 grid grid-cols-3 items-center gap-2 text-center">
          <Link
            href={`/teams/${encodeURIComponent(match.home_team_id)}`}
            className="group flex flex-col items-center gap-2"
          >
            <MatchTeamLogo match={match} side="home" size={48} />
            <span className="text-xs font-semibold leading-tight text-foreground group-hover:text-live sm:text-sm">
              {teamName(match, "home")}
            </span>
          </Link>
          <div>
            <div
              className={cn(
                "text-3xl font-extrabold tracking-tight sm:text-4xl",
                isLive ? "text-live" : "text-foreground",
              )}
            >
              <ScorePulse value={scoreText} flash={flash} />
            </div>
            <div className="mt-1 text-[11px] tabular-nums text-muted-foreground">
              {match.status === "UPCOMING"
                ? `${formatDateShortWIB(match.kickoff_at)} • ${formatTimeWIB(match.kickoff_at)} WIB`
                : match.minute || (isFinished ? "Full Time" : "—")}
            </div>
          </div>
          <Link
            href={`/teams/${encodeURIComponent(match.away_team_id)}`}
            className="group flex flex-col items-center gap-2"
          >
            <MatchTeamLogo match={match} side="away" size={48} />
            <span className="text-xs font-semibold leading-tight text-foreground group-hover:text-live sm:text-sm">
              {teamName(match, "away")}
            </span>
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-border/70 pt-3 text-[11px] text-muted-foreground">
          {match.stadium && (
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" /> {match.stadium}
            </span>
          )}
          {broadcast && (
            <span className="flex items-center gap-1 text-live">
              <Tv className="size-3.5" /> {broadcast}
            </span>
          )}
          {match.referee && (
            <span className="flex items-center gap-1">
              <UserRound className="size-3.5" /> Wasit: {match.referee}
            </span>
          )}
        </div>
      </section>

      <AiSlot matchId={match.id} status={match.status} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList
          variant="line"
          className="w-full justify-start overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="shrink-0 px-3 text-xs">
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === "overview" && (
        <div className="space-y-4">
          <LiveTracker match={match} events={events} />
          <MomentumCard detail={detail} />
          <TimelineCard detail={detail} />
          <div className="rounded-2xl border border-border bg-card p-4 text-center">
            <p className="text-xs text-muted-foreground">
              Butuh ringkasan instan?{" "}
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById("ai-slot-card");
                  el?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
                className="font-semibold text-ai hover:underline"
              >
                Buka AI {isLive ? "Catch Me Up" : isFinished ? "Recap" : "Preview"}
              </button>
            </p>
          </div>
        </div>
      )}

      {tab === "lineups" && <LineupsTab detail={detail} />}
      {tab === "stats" && <StatsTab detail={detail} />}
      {tab === "h2h" && <H2HTab detail={detail} />}
      {tab === "highlights" && <HighlightsTab detail={detail} />}
    </div>
  );
}

function MomentumCard({ detail }: { detail: MatchDetail }) {
  const stored = asMomentum(detail.match.momentum);
  const points = stored.length ? stored : momentumFromEvents(detail.events);
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Match Momentum (Event-Based)
          </h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Atas: {detail.match.home_team?.short_name ?? "Home"} (Hijau) • Bawah:{" "}
            {detail.match.away_team?.short_name ?? "Away"} (Biru)
          </p>
        </div>
        <span className="rounded-full border border-border bg-elevated px-2 py-0.5 text-[10px] text-foreground">
          Interval 5&apos;
        </span>
      </div>
      {points.length ? (
        <MomentumChart points={points} />
      ) : (
        <div className="py-8 text-center text-xs text-muted-foreground">
          Momentum akan muncul setelah ada key events (gol, kartu, atau tembakan). Tracker tetap
          berjalan otomatis.
        </div>
      )}
    </div>
  );
}

function TimelineCard({ detail }: { detail: MatchDetail }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-3.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Match Timeline
      </h3>
      {detail.events.length === 0 ? (
        <div className="py-4 text-center text-xs text-muted-foreground">
          Pertandingan belum dimulai. Kronologi gol, kartu, dan pergantian pemain akan muncul di
          sini saat kick-off.
        </div>
      ) : (
        <div className="space-y-3">
          {detail.events.map((ev) => {
            const isHome = ev.side === "home";
            return (
              <div key={ev.id} className="flex items-center gap-3 text-xs">
                <div className={cn("flex-1 text-right", !isHome && "pointer-events-none opacity-0")}>
                  {isHome && (
                    <>
                      <div className="font-semibold text-foreground">{ev.player_name}</div>
                      <div className="text-[11px] text-muted-foreground">{ev.detail}</div>
                    </>
                  )}
                </div>
                <div className="flex w-14 shrink-0 flex-col items-center">
                  <span className="rounded-full border border-border bg-elevated px-2 py-0.5 text-[11px] font-bold tabular-nums text-live">
                    {ev.minute}
                  </span>
                  <span className="mt-0.5 text-xs">{eventIcon(ev.event_type)}</span>
                </div>
                <div className={cn("flex-1 text-left", isHome && "pointer-events-none opacity-0")}>
                  {!isHome && (
                    <>
                      <div className="font-semibold text-foreground">{ev.player_name}</div>
                      <div className="text-[11px] text-muted-foreground">{ev.detail}</div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function LineupsTab({ detail }: { detail: MatchDetail }) {
  const lineups = useMemo(() => asLineups(detail.match.lineups), [detail.match.lineups]);
  if (!lineups) {
    return (
      <EmptyBox
        icon={<Users className="size-7" />}
        title="Lineup Resmi Belum Tersedia"
        description="Susunan pemain biasanya diumumkan 60 menit sebelum kick-off. Untuk laga tanpa data formasi, tracker tetap memakai formasi default."
      />
    );
  }
  const { homeXI = [], awayXI = [] } = lineups;
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">
          {detail.match.home_team?.short_name ?? "Home"} ({lineups.homeFormation ?? "4-3-3"})
        </span>
        <span className="text-[11px] text-muted-foreground">Tap pemain untuk profil</span>
        <span className="font-semibold">
          {detail.match.away_team?.short_name ?? "Away"} ({lineups.awayFormation ?? "4-2-3-1"})
        </span>
      </div>
      <div
        className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-live/25 sm:h-[460px]"
        style={{ background: "linear-gradient(180deg,#0d3b26 0%,#0f462d 25%,#0c3824 50%,#0f462d 75%,#0d3b26 100%)" }}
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

function LineupNode({
  player,
  away = false,
}: {
  player: { id?: string; name: string; num?: number | string; x: number; y: number };
  away?: boolean;
}) {
  const content = (
    <>
      <span
        className={cn(
          "flex size-7 items-center justify-center rounded-full border-2 text-[10px] font-bold tabular-nums text-white shadow",
          away ? "border-amber-400 bg-slate-900" : "border-live/70 bg-red-600",
        )}
      >
        {player.num ?? "•"}
      </span>
      <span className="mt-0.5 whitespace-nowrap rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-medium text-white">
        {player.name}
      </span>
    </>
  );
  const style = { left: `${player.x}%`, top: `${player.y}%` };
  return player.id ? (
    <Link
      href={`/players/${encodeURIComponent(player.id)}`}
      className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-transform hover:scale-110"
      style={style}
    >
      {content}
    </Link>
  ) : (
    <span className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={style}>
      {content}
    </span>
  );
}

function StatsTab({ detail }: { detail: MatchDetail }) {
  const rows = useMemo(() => asStats(detail.match.stats), [detail.match.stats]);
  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Team Statistics
      </h3>
      {rows.length === 0 ? (
        <div className="py-5 text-center text-xs text-muted-foreground">
          Statistik pertandingan akan tersedia begitu laga dimulai.
        </div>
      ) : (
        rows.map((st) => {
          const sum = st.home + st.away || 1;
          const hPct = Math.round((st.home / sum) * 100);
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
          5 Laga Terakhir (Form)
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
                  {row.failed ? "Form belum tersedia" : "Memuat form..."}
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
        <p className="text-xs leading-relaxed text-muted-foreground">
          Riwayat pertemuan historis belum tersedia di API saat ini. Form 5 laga terakhir dan
          klasemen liga tetap bisa diakses.
        </p>
        <Link
          href={`/leagues/${encodeURIComponent(detail.match.league_id)}`}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-live hover:underline"
        >
          Lihat klasemen liga <ChevronRight className="size-3.5" />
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
              Embed resmi mengikuti hak siar liga. Cari klip resmi di YouTube.
            </div>
          </div>
        </div>
        <a
          href={`https://www.youtube.com/results?search_query=${query}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
        >
          Cari Highlights
        </a>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {detail.match.status === "UPCOMING"
          ? "Highlights tersedia setelah pertandingan selesai."
          : "Gunakan pencarian untuk menemukan klip dari kanal resmi liga."}
      </p>
    </div>
  );
}
