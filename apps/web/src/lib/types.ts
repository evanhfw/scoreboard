export type Role = "PUBLIC" | "VIP";
export type MatchStatus = "UPCOMING" | "LIVE" | "FINISHED" | "POSTPONED";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  spoiler_free_default: boolean;
}

export interface LeagueRef {
  logo_url?: string;
  id: string;
  name: string;
  broadcast_label?: string;
  flag?: string;
}

export interface TeamRef {
  id: string;
  name: string;
  short_name: string;
  logo_url: string;
}

export interface Match {
  player_of_match?: string;
  home_red_cards?: number;
  away_red_cards?: number;
  id: string;
  league_id: string;
  home_team_id: string;
  away_team_id: string;
  kickoff_at: string;
  status: MatchStatus;
  minute: string;
  home_score: number;
  away_score: number;
  revision?: number;
  stadium: string;
  referee: string;
  is_big_match: boolean;
  home_team?: TeamRef;
  away_team?: TeamRef;
  league?: LeagueRef;
  broadcast_label?: string;
  stats?: unknown[];
  lineups?: Record<string, unknown>;
  momentum?: unknown[];
}

export interface MatchEvent {
  id: string;
  match_id: string;
  minute: string;
  event_type: string;
  side: "home" | "away";
  player_id: string;
  player_name: string;
  detail: string;
}

export interface MatchDetail {
  meetings?: {
    id: string;
    kickoff_at: string;
    home_name: string;
    away_name: string;
    home_score: number;
    away_score: number;
  }[];
  match: Match;
  events: MatchEvent[];
}

export interface StandingRow {
  league_id: string;
  season: string;
  team_id: string;
  team?: TeamRef;
  rank: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  form: string;
}

export interface PlayerStat {
  player_id: string;
  player_name: string;
  team_id: string;
  team_name?: string;
  value: number;
}

export interface LeadersResponse {
  league_id: string;
  scorers: PlayerStat[];
  assists: PlayerStat[];
}

export interface FDRFixture {
  match_id: string;
  kickoff_at: string;
  opponent: TeamRef;
  difficulty: number;
}

export interface TeamDetail {
  team: TeamRef & { league_id: string; venue: string; form_last5: string };
  league?: LeagueRef;
  fdr: FDRFixture[];
  season_points?: number;
  progression: { matchday: number; points: number }[];
}

export interface PlayerDetail {
  season?: string;
  minutes?: number;
  player: {
    id: string;
    team_id: string;
    name: string;
    position: string;
    jersey_number: number;
    goals: number;
    assists: number;
  };
  team?: TeamRef;
  radar: { metric: string; value: number }[];
  per90: Record<string, number>;
}

export type SearchResultType = "team" | "player" | "match";

export interface SearchResult {
  type: SearchResultType;
  id: string;
  label: string;
  sublabel: string;
  href: string;
}

export interface AISummary {
  type: "preview" | "catchup" | "recap" | "daily_brief";
  entity_id: string;
  content: string;
  model: string;
  generated_at: string;
}

export interface DailyBriefSection {
  team_id: string;
  team_name: string;
  content: string;
}

export interface DailyBrief {
  date: string;
  briefs: DailyBriefSection[];
}

export type ConditionType = "GOAL_OR_RED" | "DRAW_MIN_75" | "KICKOFF_15M";
export type AlertTargetType = "BIG_MATCH" | "FAV_TEAM" | "PINNED_MATCH";

export interface WAAlertRule {
  id: string;
  phone_e164: string;
  target_type: AlertTargetType;
  target_id: string;
  condition_type: ConditionType;
  quiet_start: string;
  quiet_end: string;
  is_enabled: boolean;
  created_at: string;
}

export interface SSEEventPayload {
  event_id?: string;
  match_id: string;
  league_id: string;
  home_team_id: string;
  away_team_id: string;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  minute?: string;
  event_type?: string;
  side?: "home" | "away";
  player_id?: string;
  player_name?: string;
  detail?: string;
  status?: MatchStatus;
  revision?: number;
  is_big_match?: boolean;
  occurred_at?: string;
  updated_at?: string;
}
