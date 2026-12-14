import type { Match, MatchEvent } from "@/lib/types";

export function localParts(value: string | Date): Record<string, string> {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat("en-GB", {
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

export function localDateKey(value: string | Date = new Date()): string {
  const p = localParts(value);
  return `${p.year}-${p.month}-${p.day}`;
}

export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate(),
  ).padStart(2, "0")}`;
}

export function formatLocalTime(value: string): string {
  const p = localParts(value);
  return `${p.hour}:${p.minute}`;
}

export function formatDayMonth(value: string): string {
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatDateShort(value: string): string {
  return formatDayMonth(value);
}

export function weekdayShort(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(value);
}

export function dayMonth(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(value);
}

/** Calendar strip anchored on "today" in local time, from yesterday to +5 days. */
export function dateStrip(
  todayKey = localDateKey(),
): { key: string; weekday: string; label: string; title: string }[] {
  const offsets: { offset: number; title: string }[] = [
    { offset: -1, title: "Yesterday" },
    { offset: 0, title: "Today" },
    { offset: 1, title: "Tomorrow" },
    { offset: 2, title: "" },
    { offset: 3, title: "" },
    { offset: 4, title: "" },
    { offset: 5, title: "" },
  ];
  return offsets.map(({ offset, title }) => {
    const key = shiftDateKey(todayKey, offset);
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d, 12);
    return {
      key,
      weekday: offset === 0 ? "Today" : weekdayShort(date),
      label: dayMonth(date),
      title,
    };
  });
}

export function statusLabel(match: Match): string {
  if (match.status === "LIVE") return match.minute || "LIVE";
  if (match.status === "FINISHED") return "FT";
  if (match.status === "POSTPONED") return "Postponed";
  return formatLocalTime(match.kickoff_at);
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
    ? (match.home_team?.short_name ?? match.home_team?.name ?? "Home")
    : (match.away_team?.short_name ?? match.away_team?.name ?? "Away");
}

export function teamName(match: Match, side: "home" | "away"): string {
  return side === "home" ? (match.home_team?.name ?? "Home") : (match.away_team?.name ?? "Away");
}

export function teamLogo(match: Match, side: "home" | "away"): string | undefined {
  return side === "home" ? match.home_team?.logo_url : match.away_team?.logo_url;
}

export type StatRow = { label: string; home: number; away: number; suffix?: string };

export function asStats(match: Match): StatRow[] {
  const input = match.stats;
  if (!Array.isArray(input)) return [];
  const rows: StatRow[] = [];
  // The provider also sends one row per team, with formatted values.
  const pairs = new Map<string, Partial<StatRow>>();

  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === "string" ? r.label : typeof r.name === "string" ? r.name : null;
    if (!label) continue;
    if (r.team_id != null) {
      const key = String(r.name || label);
      const text = String(r.value ?? "").trim();
      const value = Number(text.replace(/%$/, ""));
      if (!text || !Number.isFinite(value)) continue;
      const row = pairs.get(key) ?? { label };
      if (String(r.team_id) === match.home_team_id) row.home = value;
      else if (String(r.team_id) === match.away_team_id) row.away = value;
      else continue;
      if (text.endsWith("%") || /possession/i.test(label)) row.suffix = "%";
      pairs.set(key, row);
      continue;
    }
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
  for (const row of pairs.values()) {
    if (row.home != null && row.away != null && row.label)
      rows.push({ label: row.label, home: row.home, away: row.away, suffix: row.suffix });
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

export function eventLabel(type: string) {
  const labels: Record<string, string> = {
    goal: "Goal",
    own_goal: "Own goal",
    red: "Red card",
    red_card: "Red card",
    yellow: "Yellow card",
    yellow_card: "Yellow card",
    sub: "Substitution",
    substitution: "Substitution",
    var: "VAR review",
    shot: "Shot",
  };
  return labels[type] ?? type.replaceAll("_", " ");
}

export function matchEvents(events: MatchEvent[]) {
  const minute = (s: string) => Number.parseInt(s, 10) || 0;
  return [...events].sort(
    (a, b) =>
      minute(a.minute) - minute(b.minute) || minute(a.minute.split("+")[1]) - minute(b.minute.split("+")[1]),
  );
}

export type LineupPlayer = {
  id?: string;
  name: string;
  num?: number | string;
  x?: number;
  y?: number;
  starter?: boolean;
  position?: string;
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
      if (!name) continue;
      players.push({
        id: typeof r.id === "string" ? r.id : undefined,
        name,
        num:
          typeof r.num === "number" || typeof r.num === "string"
            ? r.num
            : typeof r.jersey === "number"
              ? r.jersey
              : undefined,
        x: r.x != null && Number.isFinite(x) ? x : undefined,
        y: r.y != null && Number.isFinite(y) ? y : undefined,
        starter: r.starter === true,
        position: typeof r.position === "string" ? r.position : undefined,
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
  revision?: number;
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
  player_id?: string;
  player_name?: string;
  detail?: string;
  revision?: number;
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
    case "var":
      return "VAR";
    case "substitution":
    case "sub":
      return "🔄";
    default:
      return "•";
  }
}

export function formLetters(form: string | undefined): string[] {
  return (form ?? "")
    .toUpperCase()
    .replace(/[^WDL]/g, "")
    .slice(-5)
    .split("");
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
  const rev = Number(r.revision);
  return {
    match_id: r.match_id,
    home_score: home,
    away_score: away,
    minute: typeof r.minute === "string" ? r.minute : undefined,
    status,
    revision: Number.isFinite(rev) && rev > 0 ? rev : undefined,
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
  const rev = Number(r.revision);
  return {
    event_id: typeof r.event_id === "string" ? r.event_id : undefined,
    match_id: r.match_id,
    home_score: home,
    away_score: away,
    minute: typeof r.minute === "string" ? r.minute : undefined,
    event_type: typeof r.event_type === "string" ? r.event_type : undefined,
    side: r.side === "home" || r.side === "away" ? r.side : undefined,
    player_id: typeof r.player_id === "string" ? r.player_id : undefined,
    player_name: typeof r.player_name === "string" ? r.player_name : undefined,
    detail: typeof r.detail === "string" ? r.detail : undefined,
    revision: Number.isFinite(rev) && rev > 0 ? rev : undefined,
  };
}
