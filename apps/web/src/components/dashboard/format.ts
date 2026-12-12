import type { Match, MatchEvent } from "@/lib/types";

const WIB = "Asia/Jakarta";

export function wibParts(value: string | Date): Record<string, string> {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const out: Record<string, string> = {};
  for (const p of parts) out[p.type] = p.value;
  return out;
}

export function wibDateKey(value: string | Date = new Date()): string {
  const p = wibParts(value);
  return `${p.year}-${p.month}-${p.day}`;
}

export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate(),
  ).padStart(2, "0")}`;
}

export function formatTimeWIB(value: string): string {
  const p = wibParts(value);
  return `${p.hour}:${p.minute}`;
}

export function formatDayMonthWIB(value: string): string {
  const date = new Date(value);
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB,
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatDateShortWIB(value: string): string {
  return formatDayMonthWIB(value);
}

export function weekdayShortID(value: Date): string {
  return new Intl.DateTimeFormat("id-ID", { timeZone: WIB, weekday: "short" }).format(value);
}

export function dayMonthID(value: Date): string {
  return new Intl.DateTimeFormat("id-ID", { timeZone: WIB, day: "numeric", month: "short" }).format(
    value,
  );
}

/** Calendar strip anchored on "today" in WIB, from yesterday to +5 days. */
export function dateStrip(todayKey = wibDateKey()): { key: string; weekday: string; label: string; title: string }[] {
  const offsets: { offset: number; title: string }[] = [
    { offset: -1, title: "Kemarin" },
    { offset: 0, title: "Hari Ini" },
    { offset: 1, title: "Besok" },
    { offset: 2, title: "" },
    { offset: 3, title: "" },
    { offset: 4, title: "" },
    { offset: 5, title: "" },
  ];
  return offsets.map(({ offset, title }) => {
    const key = shiftDateKey(todayKey, offset);
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d, 3));
    return {
      key,
      weekday: offset === 0 ? "Hari" : weekdayShortID(date),
      label: dayMonthID(date),
      title,
    };
  });
}

export function statusLabel(match: Match): string {
  if (match.status === "LIVE") return match.minute || "LIVE";
  if (match.status === "FINISHED") return "FT";
  if (match.status === "POSTPONED") return "Tunda";
  return formatTimeWIB(match.kickoff_at);
}

export function scoreVisible(spoilerFree: boolean, match: Match): boolean {
  return !(spoilerFree && match.status === "FINISHED");
}

export function displayScore(spoilerFree: boolean, match: Match, side: "home" | "away"): string {
  if (!scoreVisible(spoilerFree, match)) return "–";
  return String(side === "home" ? match.home_score : match.away_score);
}

export function teamShort(match: Match, side: "home" | "away"): string {
  return side === "home"
    ? match.home_team?.short_name ?? match.home_team?.name ?? "Home"
    : match.away_team?.short_name ?? match.away_team?.name ?? "Away";
}

export function teamName(match: Match, side: "home" | "away"): string {
  return side === "home"
    ? match.home_team?.name ?? "Home"
    : match.away_team?.name ?? "Away";
}

export function teamLogo(match: Match, side: "home" | "away"): string | undefined {
  return side === "home" ? match.home_team?.logo_url : match.away_team?.logo_url;
}

export type StatRow = { label: string; home: number; away: number; suffix?: string };

export function asStats(input: unknown): StatRow[] {
  if (!Array.isArray(input)) return [];
  const rows: StatRow[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === "string" ? r.label : typeof r.name === "string" ? r.name : null;
    if (!label) continue;
    const home = Number(r.home ?? r.home_value);
    const away = Number(r.away ?? r.away_value);
    if (!Number.isFinite(home) || !Number.isFinite(away)) continue;
    rows.push({
      label,
      home,
      away,
      suffix: typeof r.suffix === "string" ? r.suffix : undefined,
    });
  }
  return rows;
}

export type MomentumPoint = { label: string; value: number; isGoal?: boolean };

export function asMomentum(input: unknown): MomentumPoint[] {
  if (!Array.isArray(input)) return [];
  const points: MomentumPoint[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const rawLabel = r.label ?? r.minute ?? r.min;
    const home = Number(r.home);
    const away = Number(r.away);
    const value = Number.isFinite(Number(r.value ?? r.momentum))
      ? Number(r.value ?? r.momentum)
      : Number.isFinite(home) && Number.isFinite(away)
        ? home - away
        : Number.NaN;
    if (rawLabel === undefined || !Number.isFinite(value)) continue;
    const label = String(rawLabel).includes("'") ? String(rawLabel) : `${String(rawLabel)}'`;
    points.push({ label, value, isGoal: Boolean(r.is_goal ?? r.goal) });
  }
  return points;
}

export function momentumFromEvents(events: MatchEvent[]): MomentumPoint[] {
  return events
    .filter((e) => e.event_type === "goal" || e.event_type === "own_goal" || e.event_type === "penalty")
    .map((e) => ({
      label: e.minute || "",
      value: e.side === "home" ? 80 : -80,
      isGoal: true,
    }));
}

export type LineupPlayer = {
  id?: string;
  name: string;
  num?: number | string;
  x: number;
  y: number;
};

export type Lineups = {
  homeFormation?: string;
  awayFormation?: string;
  homeXI?: LineupPlayer[];
  awayXI?: LineupPlayer[];
};

export function asLineups(input: unknown): Lineups | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const readXI = (value: unknown): LineupPlayer[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const players: LineupPlayer[] = [];
    for (const p of value) {
      if (!p || typeof p !== "object") continue;
      const r = p as Record<string, unknown>;
      const name = typeof r.name === "string" ? r.name : null;
      const x = Number(r.x);
      const y = Number(r.y);
      if (!name || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      players.push({
        id: typeof r.id === "string" ? r.id : undefined,
        name,
        num: typeof r.num === "number" || typeof r.num === "string" ? r.num : undefined,
        x,
        y,
      });
    }
    return players.length ? players : undefined;
  };
  const homeSide = raw.home && typeof raw.home === "object" ? (raw.home as Record<string, unknown>) : null;
  const awaySide = raw.away && typeof raw.away === "object" ? (raw.away as Record<string, unknown>) : null;
  const lineups: Lineups = {
    homeFormation:
      typeof raw.homeFormation === "string"
        ? raw.homeFormation
        : typeof homeSide?.formation === "string"
          ? homeSide.formation
          : undefined,
    awayFormation:
      typeof raw.awayFormation === "string"
        ? raw.awayFormation
        : typeof awaySide?.formation === "string"
          ? awaySide.formation
          : undefined,
    homeXI: readXI(raw.homeXI ?? homeSide?.players ?? raw.home),
    awayXI: readXI(raw.awayXI ?? awaySide?.players ?? raw.away),
  };
  return lineups.homeXI || lineups.awayXI ? lineups : null;
}

export type SSEState = {
  match_id: string;
  home_score: number;
  away_score: number;
  minute?: string;
  status?: Match["status"];
  updated_at?: string;
};

export type SSEEvent = {
  event_id?: string;
  match_id: string;
  home_score: number;
  away_score: number;
  minute?: string;
  event_type?: string;
  side?: "home" | "away";
  player_name?: string;
  detail?: string;
};

export function eventIcon(type: string): string {
  switch (type) {
    case "goal":
    case "penalty":
    case "own_goal":
      return "⚽";
    case "yellow_card":
    case "yellow":
      return "🟨";
    case "red_card":
    case "red":
      return "🟥";
    case "substitution":
    case "sub":
      return "🔄";
    default:
      return "•";
  }
}

export function formLetters(form: string | undefined): string[] {
  return (form ?? "").toUpperCase().replace(/[^WDL]/g, "").slice(-5).split("");
}

/** Tailwind class for FDR 1-5. */
export function fdrClass(difficulty: number): string {
  if (difficulty <= 2) return "bg-live/15 border-live/35 text-live";
  if (difficulty === 3) return "bg-amber-500/15 border-amber-500/35 text-amber-300";
  return "bg-rose-500/15 border-rose-500/35 text-rose-300";
}

export function fdrColor(difficulty: number): string {
  if (difficulty <= 2) return "#10B981";
  if (difficulty === 3) return "#F59E0B";
  return "#F43F5E";
}

export function parseSSEState(value: unknown): SSEState | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.match_id !== "string") return null;
  const home = Number(r.home_score);
  const away = Number(r.away_score);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  const status =
    r.status === "UPCOMING" || r.status === "LIVE" || r.status === "FINISHED" || r.status === "POSTPONED"
      ? r.status
      : undefined;
  return {
    match_id: r.match_id,
    home_score: home,
    away_score: away,
    minute: typeof r.minute === "string" ? r.minute : undefined,
    status,
    updated_at: typeof r.updated_at === "string" ? r.updated_at : undefined,
  };
}

export function parseSSEEvent(value: unknown): SSEEvent | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.match_id !== "string") return null;
  const home = Number(r.home_score);
  const away = Number(r.away_score);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  return {
    event_id: typeof r.event_id === "string" ? r.event_id : undefined,
    match_id: r.match_id,
    home_score: home,
    away_score: away,
    minute: typeof r.minute === "string" ? r.minute : undefined,
    event_type: typeof r.event_type === "string" ? r.event_type : undefined,
    side: r.side === "home" || r.side === "away" ? r.side : undefined,
    player_name: typeof r.player_name === "string" ? r.player_name : undefined,
    detail: typeof r.detail === "string" ? r.detail : undefined,
  };
}
