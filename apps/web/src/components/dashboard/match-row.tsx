"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Pin, PinOff, Ellipsis, CalendarPlus, ArrowUpRight, EyeOff } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import type { Match } from "@/lib/types";
import { useUI } from "@/stores/ui";
import { cn } from "@/lib/utils";
import { asStats, scoreVisible, statusLabel, teamName, teamShort } from "./format";
import { usePinToggle } from "./queries";
import { usePreferences } from "./preferences";
import { MatchTeamLogo } from "./bits";
import { useGoalFlash } from "./live-tracker";

export function Score({ match: m }: { match: Match }) {
  const hide = useUI((s) => s.spoilerFree);
  if (!scoreVisible(hide, m)) return <EyeOff size={16} aria-label="Score hidden" />;
  if (m.status === "UPCOMING" || m.status === "POSTPONED")
    return <span className="text-sm font-medium text-muted-foreground">vs</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {m.home_score} <span className="opacity-50">–</span> {m.away_score}
    </span>
  );
}

export function PinButton({ id }: { id: string }) {
  const pinned = useUI((s) => s.pinned.includes(id));
  const toggle = usePinToggle();
  return (
    <button
      className="rounded-lg p-2 text-muted-foreground hover:bg-elevated aria-pressed:text-live"
      title={pinned ? "Unpin" : "Pin match"}
      aria-label={pinned ? "Unpin" : "Pin match"}
      aria-pressed={pinned}
      onClick={() => toggle(id)}
    >
      {pinned ? <PinOff size={17} /> : <Pin size={17} />}
    </button>
  );
}

export function MatchRow({ match: m, preview }: { match: Match; preview: () => void }) {
  const compact = usePreferences((s) => s.compact);
  const spoiler = useUI((s) => s.spoilerFree);
  const flash = useGoalFlash(m);
  const live = m.status === "LIVE";
  const toggle = usePinToggle();
  const hold = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(hold.current), []);
  const start = useRef([0, 0]);
  const fired = useRef(false);
  const stop = () => clearTimeout(hold.current);
  const href = "/matches/" + encodeURIComponent(m.id);
  const totals = asStats(m).find((row) => /red.?cards?/i.test(row.label));
  const cards = { home: totals?.home ?? m.home_red_cards, away: totals?.away ?? m.away_red_cards };
  const [open, setOpen] = useState(false);
  const team = (side: "away" | "home") => (
    <span className={cn("flex min-w-0 items-center gap-1 sm:gap-2.5", side === "home" && "flex-row-reverse")}>
      <span
        className={cn(
          "shrink-0",
          !m[side === "home" ? "home_team" : "away_team"]?.logo_url && "hidden sm:inline",
        )}
      >
        <MatchTeamLogo match={m} side={side} size={compact ? 19 : 24} />
      </span>
      {scoreVisible(spoiler, m) && !!cards?.[side] && (
        <span title={cards[side] + " red cards"} className="h-3 w-2 shrink-0 rounded-[1px] bg-red-500" />
      )}
      <span className="hidden truncate sm:inline">{teamName(m, side)}</span>
      <span className="truncate text-xs sm:hidden">{teamShort(m, side)}</span>
    </span>
  );
  return (
    <div className={cn("flex items-center px-1 hover:bg-elevated/60 sm:px-3", flash && "event-flash")}>
      <Link
        href={href}
        className={cn(
          "grid min-w-0 flex-1 touch-pan-y select-none [-webkit-touch-callout:none] grid-cols-[40px_1fr_auto_1fr] items-center gap-1 text-sm font-medium sm:grid-cols-[72px_1fr_auto_1fr] sm:gap-3",
          compact ? "py-3" : "py-4 sm:py-5",
        )}
        onPointerDown={(e) => {
          stop();
          fired.current = false;
          if (e.pointerType === "touch") {
            start.current = [e.clientX, e.clientY];
            hold.current = window.setTimeout(() => {
              fired.current = true;
              toggle(m.id);
            }, 550);
          }
        }}
        onPointerMove={(e) => {
          if (Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 10) stop();
        }}
        onPointerCancel={stop}
        onPointerUp={stop}
        onPointerLeave={stop}
        onContextMenu={(e) => {
          if (fired.current) e.preventDefault();
        }}
        onClick={(e) => {
          if (fired.current) {
            e.preventDefault();
            fired.current = false;
          } else if (window.innerWidth < 768 && !e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            preview();
          }
        }}
      >
        <span className={cn("text-xs tabular-nums text-muted-foreground", live && "font-bold text-live")}>
          {m.status === "POSTPONED" ? "PPD" : statusLabel(m)}
        </span>
        {team("home")}
        <span
          className={cn(
            "flex w-12 justify-center rounded-lg bg-background/60 py-1 text-sm font-bold sm:w-20 sm:text-base",
            live && "bg-live/10 text-live",
          )}
        >
          <Score match={m} />
        </span>
        {team("away")}
      </Link>
      <div className="flex items-center sm:ml-3">
        <PinButton id={m.id} />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            aria-label="Match options"
            className="rounded-lg px-1 py-2 text-muted-foreground hover:bg-elevated sm:p-2"
          >
            <Ellipsis size={16} />
          </PopoverTrigger>
          <PopoverContent className="grid w-52 gap-3 p-4 text-sm" align="end">
            <button
              onClick={() => {
                setOpen(false);
                preview();
              }}
              className="flex items-center gap-2"
            >
              <ArrowUpRight size={15} />
              Quick view
            </button>
            <a className="flex items-center gap-2" href={"/api/v1" + href + "/ics"}>
              <CalendarPlus size={15} />
              Add to calendar
            </a>
            {m.broadcast_label && <span className="text-xs text-muted-foreground">{m.broadcast_label}</span>}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
