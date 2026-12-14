"use client";
import { PlayerLink } from "./player-link";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Focus,
  GripVertical,
  Maximize,
  Minimize,
  Pin,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import type { Match } from "@/lib/types";
import { useUI } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { useMatches, usePinResults } from "./queries";
import { MomentumStrip, useGoalFlash } from "./live-tracker";
import { PinButton } from "./match-row";
import { Scoreboard } from "./spotlight";
import { eventLabel, matchEvents, teamName, teamShort } from "./format";
import { usePreferences } from "./preferences";
import { EmptyBox, LoadingBlock, QueryError } from "./bits";
import { LastUpdate, useSnapshot } from "./match-stream";

function WallTile({
  q,
  match,
  focused,
  onFocus,
  onMove,
  onDrop,
  onGoal,
  alone,
}: {
  q: ReturnType<typeof usePinResults>[number];
  match: Match;
  focused: boolean;
  onFocus: () => void;
  onMove: () => void;
  onDrop: (id: string) => void;
  onGoal: () => void;
  alone: boolean;
}) {
  const m = q.data?.match ?? match;
  const hidden = useUI((s) => s.spoilerFree) && m.status === "FINISHED";
  const flash = useGoalFlash(m, onGoal);
  const lastEvent = hidden ? undefined : matchEvents(q.data?.events ?? []).at(-1);
  return (
    <article
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(e.dataTransfer.getData("text/plain"));
      }}
      className={cn(
        "space-y-3 rounded-2xl border bg-card p-3 sm:px-5",
        flash && "event-flash",
        focused && "border-live/40",
      )}
    >
      <div className="flex items-center gap-2 text-sm">
        {!alone && (
          <button
            title="Drag to reorder or move first"
            aria-label="Move first"
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", m.id)}
            onClick={onMove}
            className="cursor-grab p-1 text-muted-foreground"
          >
            <GripVertical size={17} />
          </button>
        )}
        <span className="mr-auto truncate font-semibold">{m.league?.name || m.league_id}</span>
        <PinButton id={m.id} />
        <button
          className="tool"
          aria-label={focused ? "Exit focus" : "Focus match"}
          aria-pressed={focused}
          onClick={onFocus}
        >
          <Focus />
        </button>
      </div>
      <Scoreboard match={m} small={!focused} />
      {flash && (
        <p role="status" className="text-center font-bold text-live">
          Goal · Score updated
        </p>
      )}
      {!hidden && (
        <div className="space-y-3">
          {lastEvent && (
            <p aria-live="polite" className="truncate text-xs text-muted-foreground">
              <span className="font-semibold tabular-nums text-live">{lastEvent.minute}</span>
              {" · "}
              {eventLabel(lastEvent.event_type)}
              {" · "}
              <span className="text-foreground">
                {lastEvent.player_name ? <PlayerLink id={lastEvent.player_id} name={lastEvent.player_name} /> : teamName(m, lastEvent.side)}
              </span>
            </p>
          )}
          <MomentumStrip match={m} compact={!focused} />
        </div>
      )}
      {q.isError && (
        <button onClick={() => q.refetch()} className="text-xs text-amber-300">
          Event feed unavailable. Retry
        </button>
      )}
      <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>{m.broadcast_label || m.stadium}</span>
        <Link className="shrink-0 text-live" href={"/matches/" + encodeURIComponent(m.id)}>
          View match →
        </Link>
      </div>
    </article>
  );
}

export function LiveWall() {
  const pinnedIds = useUI((s) => s.pinned);
  const spoiler = useUI((s) => s.spoilerFree);
  const pins = usePinResults(pinnedIds);
  const live = useMatches(undefined, "LIVE");

  const { layout, order, change } = usePreferences();
  const [focus, setFocus] = useState("");
  const [page, setPage] = useState(0);
  const [full, setFull] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const saved = useSnapshot("wall:" + new Date().toDateString(), live.data, live.dataUpdatedAt);
  const failed = live.isError || live.isPaused;
  const games = new Map<string, Match>();
  for (const result of pins) if (result.data) games.set(result.data.match.id, result.data.match);
  for (const m of live.data ?? (failed ? saved?.data : undefined) ?? [])
    if (m.status === "LIVE") games.set(m.id, m);
  const ids = [
    ...order.filter((id) => games.has(id)),
    ...[...games.keys()].filter((id) => !order.includes(id)),
  ];
  const index = Math.min(page, Math.max(0, Math.ceil(ids.length / layout) - 1));
  const focused = games.has(focus);
  const visible = focused ? [focus] : ids.slice(index * layout, index * layout + layout);
  function move(from: string, to: string) {
    if (!games.has(from) || from === to) return;
    const sorted = ids.filter((id) => id !== from);
    sorted.splice(ids.indexOf(to), 0, from);
    change({ order: sorted });
  }
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === root.current);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFocus("");
        setFull(false);
      }
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
      void audio.current?.close();
    };
  }, []);
  async function fullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (full) {
      setFull(false);
      return;
    }
    try {
      await root.current!.requestFullscreen();
    } catch {
      setFull(true);
    }
  }
  async function toggleAudio() {
    if (sound) {
      setSound(false);
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setSound(true);
    } catch {
      toast.error("Sound is unavailable on this device.");
    }
  }
  function goal() {
    const ctx = audio.current;
    if (!ctx || !sound) return;
    const tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.setValueAtTime(525, ctx.currentTime);
    tone.frequency.setValueAtTime(785, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.5);
  }
  const pinError = pins.find((q) => q.isError || q.isPaused);
  const extra = visible.filter((id) => !pinnedIds.includes(id));
  const details = usePinResults(extra);
  const feeds = visible.map((id) => pins[pinnedIds.indexOf(id)] ?? details[extra.indexOf(id)]);
  const latest = visible.flatMap((id, i) => {
    const m = games.get(id)!;
    if (spoiler && m.status === "FINISHED") return [];
    const detail = feeds[i]?.data;
    const e = matchEvents(detail?.events ?? []).at(-1);
    return e
      ? [
          {
            id,
            event: e,
            text: [
              teamShort(m, "home") + " – " + teamShort(m, "away"),
              e.minute,
              eventLabel(e.event_type),

            ]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : [];
  });
  return (
    <div
      ref={root}
      className={cn("space-y-5 bg-background", full && "fixed inset-0 z-50 overflow-y-auto p-4 sm:p-8")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link className="tool" href="/matches" aria-label="Back to matches">
            <ArrowLeft />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Live Wall</h1>
          <span className="text-xs text-muted-foreground">{ids.length} matches</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([1, 2, 4] as const).map((n) => (
            <button
              className="tool"
              key={n}
              aria-label={"Show " + n + " matches"}
              aria-pressed={n === layout && !focused}
              onClick={() => {
                setFocus("");
                setPage(0);
                change({ layout: n });
              }}
            >
              {n === 4 ? "2 × 2" : n}
            </button>
          ))}
          <button
            className="tool"
            title="Goal sound"
            aria-label="Goal sound"
            aria-pressed={sound}
            onClick={toggleAudio}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button className="tool" aria-label="Fullscreen" aria-pressed={full} onClick={fullscreen}>
            {full ? <Minimize /> : <Maximize />}
          </button>
          <Link className="tool" href="/matches">
            <Plus />
            Pin match
          </Link>
        </div>
      </div>
      {focused && (
        <button onClick={() => setFocus("")} className="text-sm text-live">
          ← Return to grid
        </button>
      )}
      {!focused && ids.length > layout && (
        <div className="flex items-center justify-center gap-4 text-sm">
          <button
            aria-label="Previous matches"
            disabled={index === 0}
            className="tool disabled:opacity-40"
            onClick={() => setPage(index - 1)}
          >
            <ArrowLeft />
          </button>
          {index + 1} / {Math.ceil(ids.length / layout)}
          <button
            aria-label="Next matches"
            className="tool disabled:opacity-40"
            disabled={(index + 1) * layout >= ids.length}
            onClick={() => setPage(index + 1)}
          >
            <ArrowRight />
          </button>
        </div>
      )}
      {failed && (live.data || saved) ? (
        <LastUpdate time={live.dataUpdatedAt || saved!.updated} retry={() => live.refetch()} />
      ) : failed ? (
        <QueryError label="Unable to load live matches" error={live.error} onRetry={() => live.refetch()} />
      ) : null}
      {pinError && (
        <QueryError
          label="Unable to load pinned matches"
          error={pinError.error}
          onRetry={() => pinError.refetch()}
        />
      )}
      {!ids.length &&
        !failed &&
        !pinError &&
        (live.isPending || pins.some((p) => p.isPending) ? (
          <LoadingBlock rows={4} />
        ) : (
          <EmptyBox
            icon={<Pin />}
            title="No live matches right now"
            description="Pin upcoming fixtures to keep them on your wall."
            action={
              <Link href="/matches" className="tool">
                View fixtures
              </Link>
            }
          />
        ))}
      <div className={cn("grid gap-4", focused || layout === 1 ? "mx-auto max-w-3xl" : "md:grid-cols-2")}>
        {visible.map((id, i) => (
          <WallTile
            q={feeds[i]}
            key={id}
            match={games.get(id)!}
            focused={focused}
            onFocus={() => setFocus(focused ? "" : id)}
            onMove={() => {
              move(id, ids[0]);
              setPage(0);
            }}
            onDrop={(from) => move(from, id)}
            onGoal={goal}
            alone={ids.length === 1 || focused}
          />
        ))}
      </div>
      {!!latest.length && (
        <div
          aria-live="polite"
          className={cn(
            "sticky flex items-center gap-5 overflow-x-auto rounded-xl border bg-surface p-4 text-sm",
            full ? "bottom-0" : "bottom-16 lg:bottom-0",
          )}
        >
          <b className="shrink-0 text-live">Latest events</b>
          {latest.map((item) => (
            <span key={item.id} className="shrink-0 border-l pl-4">
              <Link className="hover:text-live" href={"/matches/" + encodeURIComponent(item.id)}>
                {item.text}
              </Link>
              {item.event.player_name && <> · <PlayerLink id={item.event.player_id} name={item.event.player_name} /></>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
