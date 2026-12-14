"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ChevronRight,
  List,
  Plus,
  Rows3,
  CalendarX,
  LayoutGrid,
} from "lucide-react";
import { useUI } from "@/stores/ui";
import type { Match } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useFavorites, useMatches, useMe, usePinResults, useToggleLeague } from "./queries";
import { MatchRow, Score } from "./match-row";
import { FollowTeams } from "./personal";
import { DatePickerPopover } from "./date-picker";
import { dateStrip, localDateKey, teamShort } from "./format";
import { QueryError, EmptyBox } from "./bits";
import { competitions, toggleItem, usePreferences } from "./preferences";
import { LastUpdate, useSnapshot } from "./match-stream";
import { Spotlight } from "./spotlight";

const filters = ["All", "Live", "Following", "Upcoming", "Pinned", "Big matches"] as const;
type Filter = (typeof filters)[number];

function groupFixtures(rows: Match[], preferred: string[]) {
  const groups = new Map<string, Match[]>();
  for (const row of rows) {
    if (!groups.has(row.league_id)) groups.set(row.league_id, []);
    groups.get(row.league_id)!.push(row);
  }
  return [...groups].sort(
    ([a, x], [b, y]) =>
      Number(preferred.includes(b)) - Number(preferred.includes(a)) ||
      (x[0].league?.name || a).localeCompare(y[0].league?.name || b),
  );
}

export function MatchesFeed() {
  const user = useMe();
  const [today, setToday] = useState("");
  const [date, setDate] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [quick, setQuick] = useState<Match | null>(null);
  const [zone, setZone] = useState("");
  useEffect(() => {
    const sync = () => {
      setToday(localDateKey());
      setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    };
    sync();
    const timer = setInterval(sync, 60000);
    function following() {
      if (location.hash === "#following") {
        setFilter("Following");
        window.scrollTo(0, 0);
      } else setFilter((f) => (f === "Following" ? "All" : f));
    }
    function reset() {
      setDate("");
      setFilter("All");
      window.scrollTo(0, 0);
    }
    following();
    window.addEventListener("focus", sync);
    window.addEventListener("hashchange", following);
    window.addEventListener("rondo-following", following);
    window.addEventListener("rondo-all", reset);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("hashchange", following);
      window.removeEventListener("rondo-following", following);
      window.removeEventListener("rondo-all", reset);
    };
  }, []);
  const current = date || today;
  const fixtures = useMatches(current);
  const live = useMatches(undefined, "LIVE");
  const favourites = useFavorites();
  const pins = useUI((s) => s.pinned);
  const spoiler = useUI((s) => s.spoilerFree);
  const pinned = usePinResults(pins);
  const settings = usePreferences();
  const toggleLeague = useToggleLeague();
  const source = filter === "Live" ? live : fixtures;
  const fallback = useSnapshot(
    zone + ":" + current + (filter === "Live" ? ":live" : ""),
    source.data,
    source.dataUpdatedAt,
  );
  const unavailable = source.isError || source.isPaused;
  const saved = unavailable && !source.data ? fallback : undefined;
  const all = source.data ?? saved?.data ?? [];
  const followedTeam = (m: Match) =>
    !!favourites.data?.some((id) => id === m.home_team_id || id === m.away_team_id);
  const followed = (m: Match) => followedTeam(m) || settings.leagues.includes(m.league_id);
  const pinnedOnly = filter === "Pinned";
  const rows = pinnedOnly
    ? pinned.flatMap((p) => (p.data ? [p.data.match] : []))
    : all.filter((m) => {
        switch (filter) {
          case "Live":
            return m.status === "LIVE";
          case "Following":
            return followed(m);
          case "Upcoming":
            return m.status === "UPCOMING";
          case "Big matches":
            return m.is_big_match;
          default:
            return true;
        }
      });
  const rank = (m: Match) =>
    (followed(m) ? 100 : 0) +
    (pins.includes(m.id) ? 50 : 0) +
    (m.is_big_match ? 20 : 0) +
    (m.status === "LIVE" ? 8 : m.status === "UPCOMING" ? 4 : 0);
  const featured =
    filter === "All" && settings.featured && !saved
      ? rows
          .filter((m) => m.status !== "POSTPONED" && (!spoiler || m.status !== "FINISHED") && rank(m) >= 8)
          .sort((a, b) => rank(b) - rank(a))[0]
      : undefined;
  const dates = today ? dateStrip(today) : [];
  const liveRows = live.data?.filter((m) => m.status === "LIVE") ?? [];
  const failedPin = pinned.find((p) => p.isError || p.isPaused);
  const failed = pinnedOnly
    ? failedPin
    : filter === "Following" && user.data && favourites.isError
      ? favourites
      : unavailable && !source.data && !saved
        ? source
        : null;
  const loading = pinnedOnly
    ? pinned.some((p) => p.isPending)
    : !saved && (source.isPending || (filter === "Following" && favourites.isPending));
  function choose(next: Filter) {
    setFilter(next);
    if (next !== "Following" && location.hash === "#following")
      history.replaceState(null, "", location.pathname);
  }
  const showDate = !pinnedOnly && filter !== "Live";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {user.data?.name ? "Welcome, " + user.data.name.split(" ")[0] : "Matchday"}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {today &&
              new Date(today + "T12:00").toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}{" "}
            · {zone.replaceAll("_", " ")}
          </p>
        </div>
        <Link href="/live-wall" className="tool">
          <LayoutGrid />
          Live Wall
        </Link>
      </div>
      {featured && (
        <div className="hidden md:block">
          <Spotlight key={featured.id} match={featured} />
        </div>
      )}
      <div className="sticky top-16 z-20 space-y-2 bg-background/95 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <div className="no-scrollbar flex min-w-0 flex-1 snap-x gap-1 overflow-x-auto">
            {dates.map((d) => (
              <button
                key={d.key}
                aria-pressed={showDate && d.key === current}
                onClick={() => {
                  setDate(d.key === today ? "" : d.key);
                  if (!showDate) choose("All");
                }}
                className="min-w-[73px] flex-1 snap-start rounded-xl border border-transparent px-1 py-2 text-center text-xs text-muted-foreground hover:bg-card aria-pressed:border-live/30 aria-pressed:bg-live/10 aria-pressed:text-live"
              >
                <span className="block">{d.title || d.weekday}</span>
                <b className="mt-1 block tabular-nums">{d.label}</b>
              </button>
            ))}
          </div>
          <DatePickerPopover
            value={current}
            today={today}
            highlightCustom={Boolean(current && showDate && !dates.some((d) => d.key === current))}
            onSelect={(key) => {
              setDate(key === today ? "" : key);
              if (!showDate) choose("All");
            }}
          />
        </div>
        <div className="flex items-center gap-1">
          <div className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
            {filters.map((f) => (
              <button
                key={f}
                aria-pressed={f === filter}
                className="shrink-0 rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-elevated aria-pressed:bg-live aria-pressed:text-primary-foreground sm:text-sm"
                onClick={() => choose(f)}
              >
                {f}
                {f === "Live" && live.data ? " " + liveRows.length : f === "Pinned" ? " " + pins.length : ""}
              </button>
            ))}
          </div>
          <button
            className="tool"
            aria-label="Compact fixtures"
            title={settings.compact ? "Use comfortable rows" : "Use compact rows"}
            aria-pressed={settings.compact}
            onClick={() => settings.change({ compact: !settings.compact })}
          >
            {settings.compact ? <Rows3 /> : <List />}
          </button>
        </div>
      </div>
      {filter === "All" && current === today && liveRows.length > 0 && (
        <div className="no-scrollbar flex snap-x gap-2 overflow-x-auto md:hidden">
          {liveRows.map((m) => (
            <button
              key={m.id}
              onClick={() => setQuick(m)}
              className="flex shrink-0 snap-start items-center gap-2 rounded-xl border bg-card px-3 py-3 text-xs font-semibold"
            >
              <span className="text-live">{m.minute || "Live"}</span>
              {teamShort(m, "home")}
              <Score match={m} />
              {teamShort(m, "away")}
            </button>
          ))}
        </div>
      )}
      {filter === "Following" && <FollowTeams label="Manage teams" />}
      {!pinnedOnly && unavailable && (source.data || saved) && (
        <LastUpdate time={saved?.updated ?? source.dataUpdatedAt} retry={() => source.refetch()} />
      )}
      {failed && (
        <QueryError
          error={failed.error}
          label={failedPin ? "Some pins could not load" : "Unable to load fixtures"}
          onRetry={() => failed.refetch()}
        />
      )}
      {loading && !failed ? (
        <div aria-label="Loading fixtures" className="space-y-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : !rows.length && !failed ? (
        <EmptyBox
          icon={<CalendarX />}
          title={
            filter === "Following" && !favourites.data?.length && !settings.leagues.length
              ? "Follow your first league or team"
              : pinnedOnly
                ? "No pinned matches"
                : filter === "Live"
                  ? "No live matches right now"
                  : filter === "All"
                    ? "No matches scheduled for this day"
                    : "No matching fixtures"
          }
          description={
            pinnedOnly
              ? "Pin a fixture to bring it here and into Live Wall."
              : filter === "Following"
                ? "Follow leagues or teams to personalise this feed, or switch to All competitions."
                : "Choose another day or view the full schedule."
          }
          action={
            <button
              className="tool"
              onClick={() => {
                if (filter === "Following") choose("All");
                else {
                  setDate("");
                  choose("All");
                }
              }}
            >
              {filter === "Following" ? "Show all competitions" : "Today’s fixtures"}
            </button>
          }
        />
      ) : (
        groupFixtures(rows, settings.leagues).map(([id, group]) => {
          const closed = settings.collapsed.includes(id);
          const leagueName = group[0].league?.name || competitions.find((l) => l.id === id)?.label || id;
          const isFollowingLeague = settings.leagues.includes(id);
          return (
            <section key={id} className="overflow-hidden rounded-2xl border bg-card">
              <div className="flex items-center justify-between gap-2 border-b bg-elevated/55 px-2 py-2 sm:px-4">
                <button
                  className="flex min-w-0 items-center gap-2 py-1.5 text-sm font-semibold"
                  aria-expanded={!closed}
                  onClick={() => settings.change({ collapsed: toggleItem(settings.collapsed, id) })}
                >
                  <ChevronDown size={16} className={cn("shrink-0 transition", closed && "-rotate-90")} />
                  {group[0].league?.logo_url ? (
                    <img alt="" className="size-5" src={group[0].league.logo_url} />
                  ) : (
                    <span>{group[0].league?.flag || competitions.find((l) => l.id === id)?.flag}</span>
                  )}
                  <span className="truncate">{leagueName}</span>
                  <span className="text-xs text-muted-foreground">{group.length}</span>
                </button>
                <button
                  type="button"
                  aria-label={(isFollowingLeague ? "Unfollow " : "Follow ") + leagueName}
                  aria-pressed={isFollowingLeague}
                  className={cn(
                    "mr-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    isFollowingLeague
                      ? "border-live/30 bg-live/10 text-live hover:bg-live/20"
                      : "border-border/80 bg-background/60 text-muted-foreground hover:bg-elevated hover:text-foreground",
                  )}
                  onClick={() => toggleLeague(id, leagueName)}
                >
                  {isFollowingLeague ? <Check size={12} /> : <Plus size={12} />}
                  <span className="hidden sm:inline">{isFollowingLeague ? "Following" : "Follow"}</span>
                </button>
                <Link
                  href={"/leagues/" + encodeURIComponent(id)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-live"
                >
                  Standings
                  <ChevronRight size={14} />
                </Link>
              </div>
              {!closed && (
                <div className="divide-y">
                  {group.map((m) => (
                    <MatchRow key={m.id} match={m} preview={() => setQuick(m)} />
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
      <Dialog
        open={!!quick}
        onOpenChange={(open) => {
          if (!open) setQuick(null);
        }}
      >
        <DialogContent className="dashboard max-h-[85dvh] overflow-y-auto pt-10 max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-lg">
          <DialogTitle className="sr-only">Match preview</DialogTitle>
          <DialogDescription className="sr-only">Score and match actions</DialogDescription>
          {quick && <Spotlight match={quick} quick />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
