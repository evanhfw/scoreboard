import { computeLocalRecommendations } from "./team-recommendations";
import type {
  AISummary,
  DailyBrief,
  LeagueRef,
  LeadersResponse,
  Match,
  MatchDetail,
  MatchEvent,
  PlayerDetail,
  SearchResult,
  StandingRow,
  TeamDetail,
  TeamRef,
  User,
  WAAlertRule,
} from "./types";

const LEAGUES: Record<string, LeagueRef> = {
  "eng.1": { id: "eng.1", name: "Premier League", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast_label: "Vidio · Champions TV 5" },
  "uefa.champions": { id: "uefa.champions", name: "Champions League", flag: "🇪🇺", broadcast_label: "Vidio · beIN Sports 1" },
  "esp.1": { id: "esp.1", name: "La Liga", flag: "🇪🇸", broadcast_label: "beIN Sports 3" },
  "ita.1": { id: "ita.1", name: "Serie A", flag: "🇮🇹", broadcast_label: "Vidio · beIN Sports 2" },
  "idn.1": { id: "idn.1", name: "Liga Super Indonesia", flag: "🇮🇩", broadcast_label: "Indosiar · Vidio" },
};

const TEAMS: Record<string, TeamRef & { league_id: string; venue: string; form_last5: string }> = {
  ars: {
    id: "ars",
    name: "Arsenal",
    short_name: "ARS",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/359.png",
    league_id: "eng.1",
    venue: "Emirates Stadium",
    form_last5: "WWDWW",
  },
  liv: {
    id: "liv",
    name: "Liverpool",
    short_name: "LIV",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/364.png",
    league_id: "eng.1",
    venue: "Anfield",
    form_last5: "WWWDW",
  },
  mci: {
    id: "mci",
    name: "Manchester City",
    short_name: "MCI",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/382.png",
    league_id: "eng.1",
    venue: "Etihad Stadium",
    form_last5: "WLWWW",
  },
  che: {
    id: "che",
    name: "Chelsea",
    short_name: "CHE",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/363.png",
    league_id: "eng.1",
    venue: "Stamford Bridge",
    form_last5: "WDWLW",
  },
  mun: {
    id: "mun",
    name: "Manchester United",
    short_name: "MUN",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/360.png",
    league_id: "eng.1",
    venue: "Old Trafford",
    form_last5: "DLWDW",
  },
  tot: {
    id: "tot",
    name: "Tottenham Hotspur",
    short_name: "TOT",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/367.png",
    league_id: "eng.1",
    venue: "Tottenham Hotspur Stadium",
    form_last5: "WWLWD",
  },
  rma: {
    id: "rma",
    name: "Real Madrid",
    short_name: "RMA",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/86.png",
    league_id: "esp.1",
    venue: "Santiago Bernabéu",
    form_last5: "WWWWW",
  },
  bar: {
    id: "bar",
    name: "Barcelona",
    short_name: "BAR",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/83.png",
    league_id: "esp.1",
    venue: "Estadi Olímpic",
    form_last5: "WWDWL",
  },
  atm: {
    id: "atm",
    name: "Atlético Madrid",
    short_name: "ATM",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/1068.png",
    league_id: "esp.1",
    venue: "Riyadh Air Metropolitano",
    form_last5: "WDWWL",
  },
  int: {
    id: "int",
    name: "Inter Milan",
    short_name: "INT",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/110.png",
    league_id: "ita.1",
    venue: "San Siro",
    form_last5: "WWWDW",
  },
  acm: {
    id: "acm",
    name: "AC Milan",
    short_name: "ACM",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/103.png",
    league_id: "ita.1",
    venue: "San Siro",
    form_last5: "WLWDD",
  },
  bay: {
    id: "bay",
    name: "Bayern Munich",
    short_name: "BAY",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/132.png",
    league_id: "uefa.champions",
    venue: "Allianz Arena",
    form_last5: "WWWWL",
  },
  psg: {
    id: "psg",
    name: "Paris Saint-Germain",
    short_name: "PSG",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/160.png",
    league_id: "uefa.champions",
    venue: "Parc des Princes",
    form_last5: "WDWWW",
  },
  persib: {
    id: "persib",
    name: "Persib Bandung",
    short_name: "PSB",
    logo_url: "",
    league_id: "idn.1",
    venue: "Gelora Bandung Lautan Api",
    form_last5: "WWWDW",
  },
  persija: {
    id: "persija",
    name: "Persija Jakarta",
    short_name: "PSJ",
    logo_url: "",
    league_id: "idn.1",
    venue: "Jakarta International Stadium",
    form_last5: "WDWLW",
  },
};

function teamRef(id: string): TeamRef {
  const t = TEAMS[id];
  return { id: t.id, name: t.name, short_name: t.short_name, logo_url: t.logo_url };
}

function isoAtDayOffset(dayOffset: number, hour: number, minute = 0): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour, minute, 0, 0);
  return d.toISOString();
}

function dateKeyFromISO(iso: string): string {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const DEFAULT_MOMENTUM = [
  { minute: 5, value: 18 },
  { minute: 10, value: 26 },
  { minute: 15, value: -14 },
  { minute: 20, value: 38, is_goal: true },
  { minute: 25, value: -22 },
  { minute: 30, value: -35 },
  { minute: 35, value: -42, is_goal: true },
  { minute: 40, value: 12 },
  { minute: 45, value: 24 },
  { minute: 50, value: 31 },
  { minute: 55, value: -18 },
  { minute: 60, value: 44, is_goal: true },
  { minute: 65, value: 20 },
  { minute: 70, value: -28 },
];

const ARSENAL_LIVERPOOL_LINEUPS = {
  homeFormation: "4-3-3",
  awayFormation: "4-2-3-1",
  homeXI: [
    { id: "p-raya", name: "Raya", num: 22, x: 50, y: 92, starter: true, position: "GK" },
    { id: "p-white", name: "White", num: 4, x: 82, y: 78, starter: true, position: "RB" },
    { id: "p-saliba", name: "Saliba", num: 2, x: 62, y: 80, starter: true, position: "CB" },
    { id: "p-gabriel", name: "Gabriel", num: 6, x: 38, y: 80, starter: true, position: "CB" },
    { id: "p-timber", name: "Timber", num: 12, x: 18, y: 78, starter: true, position: "LB" },
    { id: "p-odegaard", name: "Ødegaard", num: 8, x: 68, y: 65, starter: true, position: "CM" },
    { id: "p-rice", name: "Rice", num: 41, x: 50, y: 69, starter: true, position: "CDM" },
    { id: "p-merino", name: "Merino", num: 23, x: 32, y: 65, starter: true, position: "CM" },
    { id: "p-saka", name: "Saka", num: 7, x: 80, y: 55, starter: true, position: "RW" },
    { id: "p-havertz", name: "Havertz", num: 29, x: 50, y: 54, starter: true, position: "ST" },
    { id: "p-martinelli", name: "Martinelli", num: 11, x: 20, y: 55, starter: true, position: "LW" },
  ],
  awayXI: [
    { id: "p-alisson", name: "Alisson", num: 1, x: 50, y: 8, starter: true, position: "GK" },
    { id: "p-trent", name: "Alexander-Arnold", num: 66, x: 18, y: 21, starter: true, position: "RB" },
    { id: "p-konate", name: "Konaté", num: 5, x: 38, y: 19, starter: true, position: "CB" },
    { id: "p-vvd", name: "Van Dijk", num: 4, x: 62, y: 19, starter: true, position: "CB" },
    { id: "p-robertson", name: "Robertson", num: 26, x: 82, y: 21, starter: true, position: "LB" },
    { id: "p-gravenberch", name: "Gravenberch", num: 38, x: 38, y: 31, starter: true, position: "CDM" },
    { id: "p-macallister", name: "Mac Allister", num: 10, x: 62, y: 31, starter: true, position: "CDM" },
    { id: "p-salah", name: "Salah", num: 11, x: 20, y: 40, starter: true, position: "RW" },
    { id: "p-szoboszlai", name: "Szoboszlai", num: 8, x: 50, y: 39, starter: true, position: "CAM" },
    { id: "p-diaz", name: "Luis Díaz", num: 7, x: 80, y: 40, starter: true, position: "LW" },
    { id: "p-jota", name: "Jota", num: 20, x: 50, y: 46, starter: true, position: "ST" },
  ],
};

function createInitialMatches(): Match[] {
  return [
    {
      id: "m-ars-liv",
      league_id: "eng.1",
      home_team_id: "ars",
      away_team_id: "liv",
      kickoff_at: isoAtDayOffset(0, 19, 30),
      status: "LIVE",
      minute: "67'",
      home_score: 2,
      away_score: 1,
      revision: 1,
      stadium: "Emirates Stadium",
      referee: "Michael Oliver",
      is_big_match: true,
      home_team: teamRef("ars"),
      away_team: teamRef("liv"),
      league: LEAGUES["eng.1"],
      broadcast_label: "Vidio · Champions TV 5",
      stats: [
        { label: "Possession", home: 54, away: 46, suffix: "%" },
        { label: "Expected Goals (xG)", home: 1.92, away: 1.38 },
        { label: "Total Shots", home: 14, away: 11 },
        { label: "Shots on Target", home: 6, away: 4 },
        { label: "Big Chances", home: 3, away: 2 },
        { label: "Corners", home: 7, away: 4 },
        { label: "Pass Accuracy", home: 88, away: 85, suffix: "%" },
      ],
      lineups: ARSENAL_LIVERPOOL_LINEUPS,
      momentum: DEFAULT_MOMENTUM,
    },
    {
      id: "m-rma-bar",
      league_id: "esp.1",
      home_team_id: "rma",
      away_team_id: "bar",
      kickoff_at: isoAtDayOffset(0, 20, 0),
      status: "LIVE",
      minute: "52'",
      home_score: 1,
      away_score: 1,
      revision: 1,
      stadium: "Santiago Bernabéu",
      referee: "Jesús Gil Manzano",
      is_big_match: true,
      home_team: teamRef("rma"),
      away_team: teamRef("bar"),
      league: LEAGUES["esp.1"],
      broadcast_label: "beIN Sports 3",
      stats: [
        { label: "Possession", home: 47, away: 53, suffix: "%" },
        { label: "Expected Goals (xG)", home: 1.41, away: 1.19 },
        { label: "Total Shots", home: 10, away: 9 },
        { label: "Shots on Target", home: 4, away: 4 },
        { label: "Corners", home: 5, away: 6 },
      ],
      momentum: DEFAULT_MOMENTUM.slice(0, 10),
    },
    {
      id: "m-bay-psg",
      league_id: "uefa.champions",
      home_team_id: "bay",
      away_team_id: "psg",
      kickoff_at: isoAtDayOffset(0, 23, 0),
      status: "UPCOMING",
      minute: "",
      home_score: 0,
      away_score: 0,
      revision: 1,
      stadium: "Allianz Arena",
      referee: "Szymon Marciniak",
      is_big_match: true,
      home_team: teamRef("bay"),
      away_team: teamRef("psg"),
      league: LEAGUES["uefa.champions"],
      broadcast_label: "Vidio · beIN Sports 1",
    },
    {
      id: "m-mci-che",
      league_id: "eng.1",
      home_team_id: "mci",
      away_team_id: "che",
      kickoff_at: isoAtDayOffset(0, 22, 30),
      status: "UPCOMING",
      minute: "",
      home_score: 0,
      away_score: 0,
      revision: 1,
      stadium: "Etihad Stadium",
      referee: "Anthony Taylor",
      is_big_match: true,
      home_team: teamRef("mci"),
      away_team: teamRef("che"),
      league: LEAGUES["eng.1"],
      broadcast_label: "Vidio · Champions TV 6",
    },
    {
      id: "m-persib-persija",
      league_id: "idn.1",
      home_team_id: "persib",
      away_team_id: "persija",
      kickoff_at: isoAtDayOffset(0, 15, 30),
      status: "FINISHED",
      minute: "FT",
      home_score: 2,
      away_score: 0,
      revision: 1,
      stadium: "Gelora Bandung Lautan Api",
      referee: "Thoriq Alkatiri",
      is_big_match: true,
      player_of_match: "Ciro Alves",
      home_team: teamRef("persib"),
      away_team: teamRef("persija"),
      league: LEAGUES["idn.1"],
      broadcast_label: "Indosiar · Vidio",
      stats: [
        { label: "Possession", home: 58, away: 42, suffix: "%" },
        { label: "Total Shots", home: 15, away: 7 },
        { label: "Shots on Target", home: 6, away: 2 },
        { label: "Corners", home: 8, away: 3 },
      ],
      momentum: DEFAULT_MOMENTUM,
    },
    {
      id: "m-int-acm",
      league_id: "ita.1",
      home_team_id: "int",
      away_team_id: "acm",
      kickoff_at: isoAtDayOffset(-1, 23, 45),
      status: "FINISHED",
      minute: "FT",
      home_score: 3,
      away_score: 2,
      revision: 1,
      stadium: "San Siro",
      referee: "Daniele Orsato",
      is_big_match: true,
      player_of_match: "Lautaro Martínez",
      home_team: teamRef("int"),
      away_team: teamRef("acm"),
      league: LEAGUES["ita.1"],
      broadcast_label: "Vidio · beIN Sports 2",
      stats: [
        { label: "Possession", home: 51, away: 49, suffix: "%" },
        { label: "Expected Goals (xG)", home: 2.34, away: 1.71 },
        { label: "Shots on Target", home: 7, away: 5 },
      ],
      momentum: DEFAULT_MOMENTUM,
    },
    {
      id: "m-mun-tot",
      league_id: "eng.1",
      home_team_id: "mun",
      away_team_id: "tot",
      kickoff_at: isoAtDayOffset(1, 21, 0),
      status: "UPCOMING",
      minute: "",
      home_score: 0,
      away_score: 0,
      revision: 1,
      stadium: "Old Trafford",
      referee: "Chris Kavanagh",
      is_big_match: false,
      home_team: teamRef("mun"),
      away_team: teamRef("tot"),
      league: LEAGUES["eng.1"],
      broadcast_label: "Vidio · Champions TV 5",
    },
    {
      id: "m-atm-rma",
      league_id: "esp.1",
      home_team_id: "atm",
      away_team_id: "rma",
      kickoff_at: isoAtDayOffset(2, 22, 0),
      status: "UPCOMING",
      minute: "",
      home_score: 0,
      away_score: 0,
      revision: 1,
      stadium: "Riyadh Air Metropolitano",
      referee: "Mateu Lahoz",
      is_big_match: true,
      home_team: teamRef("atm"),
      away_team: teamRef("rma"),
      league: LEAGUES["esp.1"],
      broadcast_label: "beIN Sports 3",
    },
  ];
}

const EVENTS_BY_MATCH: Record<string, MatchEvent[]> = {
  "m-ars-liv": [
    {
      id: "ev-1",
      match_id: "m-ars-liv",
      minute: "19'",
      event_type: "goal",
      side: "home",
      player_id: "p-saka",
      player_name: "Bukayo Saka",
      detail: "Curled left-foot finish from Ødegaard through ball",
    },
    {
      id: "ev-2",
      match_id: "m-ars-liv",
      minute: "34'",
      event_type: "goal",
      side: "away",
      player_id: "p-salah",
      player_name: "Mohamed Salah",
      detail: "Low drive into far corner on transition",
    },
    {
      id: "ev-3",
      match_id: "m-ars-liv",
      minute: "42'",
      event_type: "yellow_card",
      side: "away",
      player_id: "p-macallister",
      player_name: "Alexis Mac Allister",
      detail: "Tactical foul on midfield counter",
    },
    {
      id: "ev-4",
      match_id: "m-ars-liv",
      minute: "61'",
      event_type: "goal",
      side: "home",
      player_id: "p-havertz",
      player_name: "Kai Havertz",
      detail: "Near-post header from Declan Rice corner",
    },
  ],
  "m-rma-bar": [
    {
      id: "ev-rb-1",
      match_id: "m-rma-bar",
      minute: "23'",
      event_type: "goal",
      side: "home",
      player_id: "p-vini",
      player_name: "Vinícius Júnior",
      detail: "Cut inside from the left channel",
    },
    {
      id: "ev-rb-2",
      match_id: "m-rma-bar",
      minute: "44'",
      event_type: "goal",
      side: "away",
      player_id: "p-yamal",
      player_name: "Lamine Yamal",
      detail: "Finesse strike from edge of the box",
    },
  ],
  "m-persib-persija": [
    {
      id: "ev-pp-1",
      match_id: "m-persib-persija",
      minute: "28'",
      event_type: "goal",
      side: "home",
      player_id: "p-ciro",
      player_name: "Ciro Alves",
      detail: "First-time volley inside the penalty area",
    },
    {
      id: "ev-pp-2",
      match_id: "m-persib-persija",
      minute: "79'",
      event_type: "goal",
      side: "home",
      player_id: "p-david",
      player_name: "David da Silva",
      detail: "Counter-attack finish after goalkeeper parried",
    },
  ],
  "m-int-acm": [
    {
      id: "ev-ia-1",
      match_id: "m-int-acm",
      minute: "14'",
      event_type: "goal",
      side: "home",
      player_id: "p-lautaro",
      player_name: "Lautaro Martínez",
      detail: "Clinical finish from Thuram layoff",
    },
    {
      id: "ev-ia-2",
      match_id: "m-int-acm",
      minute: "38'",
      event_type: "goal",
      side: "away",
      player_id: "p-leao",
      player_name: "Rafael Leão",
      detail: "Solo run down the left flank",
    },
    {
      id: "ev-ia-3",
      match_id: "m-int-acm",
      minute: "86'",
      event_type: "goal",
      side: "home",
      player_id: "p-lautaro",
      player_name: "Lautaro Martínez",
      detail: "Late winner from close range",
    },
  ],
};

const PLAYERS: Record<string, PlayerDetail> = {
  "p-saka": {
    player: { id: "p-saka", team_id: "ars", name: "Bukayo Saka", position: "RW", jersey_number: 7, goals: 14, assists: 11 },
    team: teamRef("ars"),
    radar: [
      { metric: "Finishing", value: 86 },
      { metric: "Creativity", value: 92 },
      { metric: "Dribbling", value: 89 },
      { metric: "Pressing", value: 84 },
      { metric: "Passing", value: 88 },
      { metric: "Physical", value: 78 },
    ],
    per90: { goals: 0.62, assists: 0.49, shots: 3.4, key_passes: 2.9, progressive_carries: 5.1 },
  },
  "p-salah": {
    player: { id: "p-salah", team_id: "liv", name: "Mohamed Salah", position: "RW", jersey_number: 11, goals: 17, assists: 10 },
    team: teamRef("liv"),
    radar: [
      { metric: "Finishing", value: 94 },
      { metric: "Creativity", value: 89 },
      { metric: "Dribbling", value: 87 },
      { metric: "Pressing", value: 79 },
      { metric: "Passing", value: 85 },
      { metric: "Physical", value: 83 },
    ],
    per90: { goals: 0.78, assists: 0.45, shots: 3.9, key_passes: 2.6, progressive_carries: 4.4 },
  },
  "p-odegaard": {
    player: { id: "p-odegaard", team_id: "ars", name: "Martin Ødegaard", position: "CM", jersey_number: 8, goals: 8, assists: 12 },
    team: teamRef("ars"),
    radar: [
      { metric: "Finishing", value: 78 },
      { metric: "Creativity", value: 96 },
      { metric: "Dribbling", value: 86 },
      { metric: "Pressing", value: 90 },
      { metric: "Passing", value: 94 },
      { metric: "Physical", value: 72 },
    ],
    per90: { goals: 0.36, assists: 0.54, shots: 2.4, key_passes: 3.8, progressive_carries: 3.7 },
  },
  "p-havertz": {
    player: { id: "p-havertz", team_id: "ars", name: "Kai Havertz", position: "ST", jersey_number: 29, goals: 12, assists: 5 },
    team: teamRef("ars"),
    radar: [
      { metric: "Finishing", value: 82 },
      { metric: "Creativity", value: 77 },
      { metric: "Dribbling", value: 76 },
      { metric: "Pressing", value: 89 },
      { metric: "Passing", value: 80 },
      { metric: "Physical", value: 87 },
    ],
    per90: { goals: 0.55, assists: 0.23, shots: 2.8, key_passes: 1.5, aerial_duels: 4.2 },
  },
  "p-vini": {
    player: { id: "p-vini", team_id: "rma", name: "Vinícius Júnior", position: "LW", jersey_number: 7, goals: 15, assists: 9 },
    team: teamRef("rma"),
    radar: [
      { metric: "Finishing", value: 88 },
      { metric: "Creativity", value: 90 },
      { metric: "Dribbling", value: 96 },
      { metric: "Pressing", value: 76 },
      { metric: "Passing", value: 82 },
      { metric: "Physical", value: 81 },
    ],
    per90: { goals: 0.69, assists: 0.41, shots: 3.6, key_passes: 2.5, progressive_carries: 6.4 },
  },
  "p-yamal": {
    player: { id: "p-yamal", team_id: "bar", name: "Lamine Yamal", position: "RW", jersey_number: 19, goals: 10, assists: 13 },
    team: teamRef("bar"),
    radar: [
      { metric: "Finishing", value: 81 },
      { metric: "Creativity", value: 94 },
      { metric: "Dribbling", value: 95 },
      { metric: "Pressing", value: 80 },
      { metric: "Passing", value: 89 },
      { metric: "Physical", value: 70 },
    ],
    per90: { goals: 0.46, assists: 0.59, shots: 3.1, key_passes: 3.3, progressive_carries: 5.9 },
  },
  "p-lautaro": {
    player: { id: "p-lautaro", team_id: "int", name: "Lautaro Martínez", position: "ST", jersey_number: 10, goals: 16, assists: 4 },
    team: teamRef("int"),
    radar: [
      { metric: "Finishing", value: 92 },
      { metric: "Creativity", value: 78 },
      { metric: "Dribbling", value: 83 },
      { metric: "Pressing", value: 88 },
      { metric: "Passing", value: 79 },
      { metric: "Physical", value: 85 },
    ],
    per90: { goals: 0.74, assists: 0.19, shots: 3.7, key_passes: 1.6, progressive_carries: 2.3 },
  },
  "p-ciro": {
    player: { id: "p-ciro", team_id: "persib", name: "Ciro Alves", position: "RW", jersey_number: 77, goals: 11, assists: 8 },
    team: teamRef("persib"),
    radar: [
      { metric: "Finishing", value: 85 },
      { metric: "Creativity", value: 84 },
      { metric: "Dribbling", value: 88 },
      { metric: "Pressing", value: 82 },
      { metric: "Passing", value: 81 },
      { metric: "Physical", value: 79 },
    ],
    per90: { goals: 0.58, assists: 0.42, shots: 3.2, key_passes: 2.4, progressive_carries: 4.5 },
  },
};

// Distribute demo results deterministically while respecting each team's table record.
function demoProgression(row: StandingRow) {
  const results = [
    ...Array<number>(row.won).fill(3),
    ...Array<number>(row.drawn).fill(1),
    ...Array<number>(row.lost).fill(0),
  ];
  let seed = row.rank;
  let points = 0;
  return Array.from({ length: row.played }, (_, i) => {
    seed = (seed * 16807) % 2147483647;
    points += results.splice(seed % results.length, 1)[0];
    return { matchday: i + 1, points };
  });
}

function buildStandings(leagueId: string): StandingRow[] {
  const byLeague: Record<string, { team_id: string; p: number; w: number; d: number; l: number; gf: number; ga: number }[]> = {
    "eng.1": [
      { team_id: "liv", p: 24, w: 18, d: 4, l: 2, gf: 56, ga: 21 },
      { team_id: "ars", p: 24, w: 17, d: 5, l: 2, gf: 52, ga: 19 },
      { team_id: "mci", p: 24, w: 15, d: 5, l: 4, gf: 50, ga: 26 },
      { team_id: "che", p: 24, w: 13, d: 6, l: 5, gf: 45, ga: 28 },
      { team_id: "tot", p: 24, w: 12, d: 5, l: 7, gf: 43, ga: 31 },
      { team_id: "mun", p: 24, w: 10, d: 6, l: 8, gf: 34, ga: 32 },
    ],
    "esp.1": [
      { team_id: "rma", p: 23, w: 18, d: 3, l: 2, gf: 54, ga: 18 },
      { team_id: "bar", p: 23, w: 16, d: 4, l: 3, gf: 57, ga: 24 },
      { team_id: "atm", p: 23, w: 15, d: 5, l: 3, gf: 42, ga: 19 },
    ],
    "ita.1": [
      { team_id: "int", p: 23, w: 17, d: 4, l: 2, gf: 51, ga: 17 },
      { team_id: "acm", p: 23, w: 13, d: 6, l: 4, gf: 41, ga: 25 },
    ],
    "uefa.champions": [
      { team_id: "liv", p: 8, w: 7, d: 1, l: 0, gf: 20, ga: 5 },
      { team_id: "ars", p: 8, w: 6, d: 1, l: 1, gf: 17, ga: 6 },
      { team_id: "bay", p: 8, w: 6, d: 0, l: 2, gf: 21, ga: 10 },
      { team_id: "rma", p: 8, w: 5, d: 2, l: 1, gf: 18, ga: 9 },
      { team_id: "int", p: 8, w: 5, d: 2, l: 1, gf: 13, ga: 4 },
      { team_id: "psg", p: 8, w: 4, d: 2, l: 2, gf: 15, ga: 11 },
    ],
    "idn.1": [
      { team_id: "persib", p: 22, w: 15, d: 5, l: 2, gf: 42, ga: 16 },
      { team_id: "persija", p: 22, w: 12, d: 6, l: 4, gf: 35, ga: 21 },
    ],
  };
  const rows = byLeague[leagueId] ?? byLeague["eng.1"];
  return rows.map((r, i) => ({
    league_id: leagueId,
    season: "2026/27",
    team_id: r.team_id,
    team: teamRef(r.team_id),
    rank: i + 1,
    played: r.p,
    won: r.w,
    drawn: r.d,
    lost: r.l,
    gf: r.gf,
    ga: r.ga,
    gd: r.gf - r.ga,
    points: r.w * 3 + r.d,
    form: TEAMS[r.team_id]?.form_last5 ?? "WWDLW",
  }));
}

function buildLeaders(leagueId: string): LeadersResponse {
  const presets: Record<string, LeadersResponse> = {
    "eng.1": {
      league_id: "eng.1",
      scorers: [
        { player_id: "p-salah", player_name: "Mohamed Salah", team_id: "liv", team_name: "Liverpool", value: 17 },
        { player_id: "p-saka", player_name: "Bukayo Saka", team_id: "ars", team_name: "Arsenal", value: 14 },
        { player_id: "p-havertz", player_name: "Kai Havertz", team_id: "ars", team_name: "Arsenal", value: 12 },
        { player_id: "p-odegaard", player_name: "Martin Ødegaard", team_id: "ars", team_name: "Arsenal", value: 8 },
      ],
      assists: [
        { player_id: "p-odegaard", player_name: "Martin Ødegaard", team_id: "ars", team_name: "Arsenal", value: 12 },
        { player_id: "p-saka", player_name: "Bukayo Saka", team_id: "ars", team_name: "Arsenal", value: 11 },
        { player_id: "p-salah", player_name: "Mohamed Salah", team_id: "liv", team_name: "Liverpool", value: 10 },
        { player_id: "p-havertz", player_name: "Kai Havertz", team_id: "ars", team_name: "Arsenal", value: 5 },
      ],
    },
    "esp.1": {
      league_id: "esp.1",
      scorers: [
        { player_id: "p-vini", player_name: "Vinícius Júnior", team_id: "rma", team_name: "Real Madrid", value: 15 },
        { player_id: "p-yamal", player_name: "Lamine Yamal", team_id: "bar", team_name: "Barcelona", value: 10 },
      ],
      assists: [
        { player_id: "p-yamal", player_name: "Lamine Yamal", team_id: "bar", team_name: "Barcelona", value: 13 },
        { player_id: "p-vini", player_name: "Vinícius Júnior", team_id: "rma", team_name: "Real Madrid", value: 9 },
      ],
    },
    "ita.1": {
      league_id: "ita.1",
      scorers: [
        { player_id: "p-lautaro", player_name: "Lautaro Martínez", team_id: "int", team_name: "Inter Milan", value: 16 },
      ],
      assists: [
        { player_id: "p-lautaro", player_name: "Lautaro Martínez", team_id: "int", team_name: "Inter Milan", value: 4 },
      ],
    },
    "idn.1": {
      league_id: "idn.1",
      scorers: [
        { player_id: "p-ciro", player_name: "Ciro Alves", team_id: "persib", team_name: "Persib Bandung", value: 11 },
      ],
      assists: [
        { player_id: "p-ciro", player_name: "Ciro Alves", team_id: "persib", team_name: "Persib Bandung", value: 8 },
      ],
    },
  };
  return presets[leagueId] ?? presets["eng.1"];
}

// Mutable in-memory demo state so interactions persist during the browser session.
const state = {
  signedIn: true,
  user: {
    id: "demo-user-1",
    email: "demo@pitchpulse.local",
    name: "Evan (Demo)",
    role: "VIP",
    spoiler_free_default: false,
  } as User,
  matches: createInitialMatches(),
  pins: ["m-ars-liv", "m-rma-bar"] as string[],
  favorites: ["ars", "rma", "persib"] as string[],
  followedLeagues: ["eng.1", "uefa.champions", "esp.1"] as string[],
  waAlerts: [
    {
      id: "wa-1",
      phone_e164: "+6281234567890",
      target_type: "BIG_MATCH",
      target_id: "all",
      condition_type: "GOAL_OR_RED",
      quiet_start: "01:00",
      quiet_end: "05:00",
      is_enabled: true,
      created_at: new Date().toISOString(),
    },
    {
      id: "wa-2",
      phone_e164: "+6281234567890",
      target_type: "FAV_TEAM",
      target_id: "ars",
      condition_type: "KICKOFF_15M",
      quiet_start: "01:00",
      quiet_end: "05:00",
      is_enabled: true,
      created_at: new Date().toISOString(),
    },
  ] as WAAlertRule[],
};

function delay(ms = 120): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mockApi<T = unknown>(
  rawPath: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  await delay(80);
  const method = (options.method ?? "GET").toUpperCase();
  const url = new URL(rawPath, "http://localhost");
  const path = url.pathname;

  // Auth
  if (path === "/api/v1/auth/me") {
    return { user: state.signedIn ? state.user : null } as T;
  }
  if (path === "/api/v1/auth/otp/request") {
    return { ok: true, message: "Demo OTP sent (use any 6 digits)" } as T;
  }
  if (path === "/api/v1/auth/otp/verify") {
    const body = (options.body ?? {}) as { email?: string };
    state.signedIn = true;
    if (body.email) state.user = { ...state.user, email: body.email };
    return { user: state.user, is_new_user: true } as T;
  }
  if (path === "/api/v1/auth/signout") {
    state.signedIn = false;
    return undefined as T;
  }

  // Matches list
  if (path === "/api/v1/matches") {
    const dateParam = url.searchParams.get("date");
    const statusParam = url.searchParams.get("status");
    let list = [...state.matches];
    if (statusParam) {
      list = list.filter((m) => m.status === statusParam);
    } else if (dateParam) {
      const exact = list.filter((m) => dateKeyFromISO(m.kickoff_at) === dateParam);
      list = exact.length > 0 ? exact : list;
    }
    return { matches: list } as T;
  }

  // Match detail
  const matchDetailMatch = path.match(/^\/api\/v1\/matches\/([^/]+)$/);
  if (matchDetailMatch) {
    const id = decodeURIComponent(matchDetailMatch[1]);
    const match = state.matches.find((m) => m.id === id) ?? state.matches[0];
    const detail: MatchDetail = {
      match,
      events: EVENTS_BY_MATCH[match.id] ?? [],
      meetings: [
        {
          id: "m-h2h-1",
          kickoff_at: isoAtDayOffset(-90, 20, 0),
          home_name: match.away_team?.name ?? "Away",
          away_name: match.home_team?.name ?? "Home",
          home_score: 1,
          away_score: 1,
        },
        {
          id: "m-h2h-2",
          kickoff_at: isoAtDayOffset(-210, 19, 30),
          home_name: match.home_team?.name ?? "Home",
          away_name: match.away_team?.name ?? "Away",
          home_score: 3,
          away_score: 1,
        },
      ],
    };
    return detail as T;
  }

  // Pins
  if (path === "/api/v1/me/pins") {
    return { match_ids: [...state.pins] } as T;
  }
  const pinMatch = path.match(/^\/api\/v1\/me\/pins\/([^/]+)$/);
  if (pinMatch) {
    const id = decodeURIComponent(pinMatch[1]);
    if (method === "POST" && !state.pins.includes(id)) state.pins.push(id);
    if (method === "DELETE") state.pins = state.pins.filter((p) => p !== id);
    return { match_ids: [...state.pins] } as T;
  }

  // Favorites
  if (path === "/api/v1/me/favorites") {
    if (method === "PUT") {
      const body = (options.body ?? {}) as { team_ids?: string[] };
      state.favorites = Array.isArray(body.team_ids) ? body.team_ids : state.favorites;
    }
    return { team_ids: [...state.favorites] } as T;
  }

  // Followed leagues
  if (path === "/api/v1/me/leagues") {
    if (method === "PUT") {
      const body = (options.body ?? {}) as { league_ids?: string[] };
      state.followedLeagues = Array.isArray(body.league_ids) ? body.league_ids : state.followedLeagues;
    }
    return { league_ids: [...state.followedLeagues] } as T;
  }

  // Team recommendations
  if (path === "/api/v1/teams/recommendations") {
    const teamIds = (url.searchParams.get("team_ids") ?? "").split(",").filter(Boolean);
    const leagueIds = (url.searchParams.get("league_ids") ?? "").split(",").filter(Boolean);
    const limit = Number(url.searchParams.get("limit") ?? 6);
    const pool = Object.values(TEAMS).map((t) => ({
      id: t.id,
      name: t.name,
      short_name: t.short_name,
      league_id: t.league_id,
      logo_url: t.logo_url,
    }));
    return {
      recommendations: computeLocalRecommendations(teamIds, leagueIds, pool, limit),
    } as T;
  }

  // League standings
  const standingsMatch = path.match(/^\/api\/v1\/leagues\/([^/]+)\/standings$/);
  if (standingsMatch) {
    const leagueId = decodeURIComponent(standingsMatch[1]);
    const league = LEAGUES[leagueId] ?? LEAGUES["eng.1"];
    return {
      league: { id: league.id, name: league.name },
      season: "2026/27",
      rows: buildStandings(leagueId),
    } as T;
  }

  // League leaders
  const leadersMatch = path.match(/^\/api\/v1\/leagues\/([^/]+)\/leaders$/);
  if (leadersMatch) {
    const leagueId = decodeURIComponent(leadersMatch[1]);
    return buildLeaders(leagueId) as T;
  }

  // Team detail
  const squadMatch = path.match(/^\/api\/v1\/teams\/([^/]+)\/players$/);
  if (squadMatch) {
    const players = Object.values(PLAYERS).map((p) => p.player).filter((p) => p.team_id === squadMatch[1]);
    return { players } as T;
  }

  const teamMatch = path.match(/^\/api\/v1\/teams\/([^/]+)$/);
  if (teamMatch) {
    const id = decodeURIComponent(teamMatch[1]);
    const team = TEAMS[id] ?? TEAMS.ars;
    const opponents = Object.values(TEAMS)
      .filter((t) => t.id !== team.id)
      .slice(0, 5);
    const row = buildStandings(team.league_id).find((entry) => entry.team_id === team.id);
    const detail: TeamDetail = {
      team,
      league: LEAGUES[team.league_id],
      fdr: opponents.map((opp, idx) => ({
        match_id: `fdr-${team.id}-${opp.id}`,
        kickoff_at: isoAtDayOffset((idx + 1) * 4, 20, 0),
        opponent: teamRef(opp.id),
        difficulty: ((idx * 2 + 1) % 5) + 1,
      })),
      season_points: row?.points,
      progression: row ? demoProgression(row) : [],
    };
    return detail as T;
  }

  // Player detail
  const playerMatch = path.match(/^\/api\/v1\/players\/([^/]+)$/);
  if (playerMatch) {
    const id = decodeURIComponent(playerMatch[1]);
    if (PLAYERS[id]) return PLAYERS[id] as T;
    const fallbackName = id.replace(/^p-/, "").replace(/-/g, " ");
    const capName = fallbackName.replace(/\b\w/g, (c) => c.toUpperCase()) || "Demo Player";
    const fallback: PlayerDetail = {
      player: {
        id,
        team_id: "ars",
        name: capName,
        position: "MF",
        jersey_number: 10,
        goals: 6,
        assists: 7,
      },
      team: teamRef("ars"),
      radar: [
        { metric: "Finishing", value: 78 },
        { metric: "Creativity", value: 84 },
        { metric: "Dribbling", value: 81 },
        { metric: "Pressing", value: 83 },
        { metric: "Passing", value: 86 },
        { metric: "Physical", value: 76 },
      ],
      per90: { goals: 0.31, assists: 0.38, shots: 2.2, key_passes: 2.1 },
    };
    return fallback as T;
  }

  // Search
  if (path === "/api/v1/search") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const limit = Number(url.searchParams.get("limit") ?? 8);
    const results: SearchResult[] = [];
    for (const t of Object.values(TEAMS)) {
      if (t.name.toLowerCase().includes(q) || t.short_name.toLowerCase().includes(q)) {
        results.push({
          type: "team",
          id: t.id,
          label: t.name,
          sublabel: LEAGUES[t.league_id]?.name ?? t.league_id,
          href: `/teams/${t.id}`,
        });
      }
    }
    for (const p of Object.values(PLAYERS)) {
      if (p.player.name.toLowerCase().includes(q)) {
        results.push({
          type: "player",
          id: p.player.id,
          label: p.player.name,
          sublabel: `${p.team?.name ?? ""} · ${p.player.position}`,
          href: `/players/${p.player.id}`,
        });
      }
    }
    for (const m of state.matches) {
      const label = `${m.home_team?.name ?? ""} vs ${m.away_team?.name ?? ""}`;
      if (label.toLowerCase().includes(q)) {
        results.push({
          type: "match",
          id: m.id,
          label,
          sublabel: m.status === "LIVE" ? `LIVE ${m.minute}` : m.status,
          href: `/matches/${m.id}`,
        });
      }
    }
    return { results: results.slice(0, limit) } as T;
  }

  // AI Daily Brief
  if (path === "/api/v1/ai/daily-brief") {
    const brief: DailyBrief = {
      date: dateKeyFromISO(new Date().toISOString()),
      briefs: [
        {
          team_id: "ars",
          team_name: "Arsenal",
          content:
            "Arsenal lead Liverpool 2-1 at the Emirates with high pressing intensity on the right flank. Saka and Ødegaard have combined for 4 key chances, while set-piece threat remains decisive.",
        },
        {
          team_id: "rma",
          team_name: "Real Madrid",
          content:
            "El Clásico is level at 1-1 early in the second half. Madrid are targeting spaces behind Barcelona's high line through Vinícius Júnior on quick transitions.",
        },
        {
          team_id: "persib",
          team_name: "Persib Bandung",
          content:
            "Persib secured a clean 2-0 home win over Persija behind Ciro Alves's Man of the Match display, extending their lead at the top of Liga Super Indonesia.",
        },
      ],
    };
    return brief as T;
  }

  // AI Match Summary
  const aiMatch = path.match(/^\/api\/v1\/ai\/matches\/([^/]+)\/(preview|catchup|recap)$/);
  if (aiMatch) {
    const matchId = decodeURIComponent(aiMatch[1]);
    const kind = aiMatch[2] as AISummary["type"];
    const m = state.matches.find((x) => x.id === matchId) ?? state.matches[0];
    const home = m.home_team?.name ?? "Home";
    const away = m.away_team?.name ?? "Away";
    const copy: Record<string, string> = {
      preview: `${home} host ${away} in a pivotal clash. Expect ${home} to control midfield possession early while ${away} look to exploit wide transitions and set-piece rebounds.`,
      catchup: `${home} ${m.home_score}–${m.away_score} ${away} (${m.minute || "LIVE"}): High-tempo contest with both sides creating clear-cut openings. Momentum has swung sharply after the hour mark as substitutions open up midfield lanes.`,
      recap: `${home} finished ${m.home_score}–${m.away_score} against ${away}. Clinical finishing in key phases and disciplined defensive shape proved the difference across 90 minutes.`,
    };
    const summary: AISummary = {
      type: kind,
      entity_id: matchId,
      content: copy[kind],
      model: "demo-mock-ai",
      generated_at: new Date().toISOString(),
    };
    return summary as T;
  }

  // VIP WA Alerts
  if (path === "/api/v1/vip/wa-alerts") {
    if (method === "GET") {
      return { rules: [...state.waAlerts] } as T;
    }
    if (method === "POST") {
      const body = (options.body ?? {}) as Partial<WAAlertRule>;
      const created: WAAlertRule = {
        id: `wa-${Date.now()}`,
        phone_e164: body.phone_e164 ?? "+6281234567890",
        target_type: body.target_type ?? "BIG_MATCH",
        target_id: body.target_id ?? "all",
        condition_type: body.condition_type ?? "GOAL_OR_RED",
        quiet_start: body.quiet_start ?? "01:00",
        quiet_end: body.quiet_end ?? "05:00",
        is_enabled: body.is_enabled ?? true,
        created_at: new Date().toISOString(),
      };
      state.waAlerts.unshift(created);
      return created as T;
    }
  }
  if (path === "/api/v1/vip/wa-alerts/test") {
    return { ok: true, message: "Demo WhatsApp test alert sent!" } as T;
  }
  const waItemMatch = path.match(/^\/api\/v1\/vip\/wa-alerts\/([^/]+)$/);
  if (waItemMatch) {
    const id = decodeURIComponent(waItemMatch[1]);
    if (method === "PATCH") {
      const body = (options.body ?? {}) as Partial<WAAlertRule>;
      const idx = state.waAlerts.findIndex((r) => r.id === id);
      if (idx >= 0) {
        state.waAlerts[idx] = { ...state.waAlerts[idx], ...body };
        return state.waAlerts[idx] as T;
      }
    }
    if (method === "DELETE") {
      state.waAlerts = state.waAlerts.filter((r) => r.id !== id);
      return undefined as T;
    }
  }

  return {} as T;
}

type SSEHandlers = Record<string, (data: unknown) => void>;
const sseSubscribers = new Set<SSEHandlers>();

const DEMO_EVENT_COPY: Record<
  "goal" | "shot" | "yellow" | "red" | "sub",
  { homePlayer: string; awayPlayer: string; detail: string }
> = {
  goal: {
    homePlayer: "Bukayo Saka",
    awayPlayer: "Mohamed Salah",
    detail: "Clinical finish into the far corner",
  },
  shot: {
    homePlayer: "Martin Ødegaard",
    awayPlayer: "Luis Díaz",
    detail: "Fierce drive parried away by the goalkeeper",
  },
  yellow: {
    homePlayer: "Declan Rice",
    awayPlayer: "Alexis Mac Allister",
    detail: "Tactical foul stopping a counter-attack",
  },
  red: {
    homePlayer: "William Saliba",
    awayPlayer: "Ibrahima Konaté",
    detail: "Denying an obvious goal-scoring opportunity",
  },
  sub: {
    homePlayer: "Leandro Trossard",
    awayPlayer: "Darwin Núñez",
    detail: "Fresh legs introduced on the flank",
  },
};

/** Emit a simulated SSE match event immediately (used by the Demo Simulator bar). */
export function triggerMockMatchEvent(
  matchId: string,
  eventType: "goal" | "shot" | "yellow" | "red" | "sub",
  side: "home" | "away",
): void {
  const match = state.matches.find((m) => m.id === matchId);
  if (!match) return;

  if (match.status !== "LIVE") {
    match.status = "LIVE";
    match.minute = "68'";
  } else {
    const currentMin = Number.parseInt(match.minute, 10) || 67;
    match.minute = `${Math.min(90, currentMin + 1)}'`;
  }

  if (eventType === "goal") {
    if (side === "home") match.home_score += 1;
    else match.away_score += 1;
  }

  match.revision = (match.revision ?? 1) + 1;
  const preset = DEMO_EVENT_COPY[eventType];
  const playerName =
    side === "home"
      ? (match.id === "m-ars-liv" ? preset.homePlayer : `${match.home_team?.short_name ?? "Home"} Forward`)
      : (match.id === "m-ars-liv" ? preset.awayPlayer : `${match.away_team?.short_name ?? "Away"} Forward`);

  const ev: MatchEvent = {
    id: `ev-demo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    match_id: match.id,
    minute: match.minute,
    event_type: eventType,
    side,
    player_id: "",
    player_name: playerName,
    detail: preset.detail,
  };

  EVENTS_BY_MATCH[match.id] = [...(EVENTS_BY_MATCH[match.id] ?? []), ev];

  const payload = {
    event_id: ev.id,
    match_id: match.id,
    home_score: match.home_score,
    away_score: match.away_score,
    minute: ev.minute,
    status: match.status,
    event_type: ev.event_type,
    side: ev.side,
    player_name: ev.player_name,
    detail: ev.detail,
    revision: match.revision,
    updated_at: new Date().toISOString(),
  };

  for (const handlers of sseSubscribers) {
    handlers.match?.(payload);
  }
}

/** Simulated live SSE stream for demo mode. */
export function mockSubscribeSSE(
  _path: string,
  handlers: SSEHandlers,
  onConnection?: (connected: boolean) => void,
): () => void {
  sseSubscribers.add(handlers);
  const openTimer = window.setTimeout(() => onConnection?.(true), 50);

  const interval = window.setInterval(() => {
    const live = state.matches.find((m) => m.id === "m-ars-liv");
    if (!live || live.status !== "LIVE") return;
    const currentMin = Number.parseInt(live.minute, 10) || 67;
    if (currentMin >= 90) return;
    live.minute = `${currentMin + 1}'`;
    live.revision = (live.revision ?? 1) + 1;

    handlers.state?.({
      match_id: live.id,
      home_score: live.home_score,
      away_score: live.away_score,
      minute: live.minute,
      status: live.status,
      revision: live.revision,
      updated_at: new Date().toISOString(),
    });
  }, 15_000);

  return () => {
    sseSubscribers.delete(handlers);
    window.clearTimeout(openTimer);
    window.clearInterval(interval);
  };
}

/** Simulated streaming AI Copilot response for demo mode. */
export async function mockPostSSE(
  _path: string,
  body: unknown,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal,
): Promise<void> {
  const query =
    body && typeof body === "object" && "query" in body ? String((body as { query: unknown }).query) : "";
  const reply = `[Demo AI Mode] Based on current matchday data for "${query}":\n\n• Arsenal 2–1 Liverpool (67') — Arsenal lead on xG (1.92 vs 1.38) with Saka and Havertz on the scoresheet.\n• Real Madrid 1–1 Barcelona (52') — Evenly poised El Clásico with fast transitions from Vinícius Júnior and Lamine Yamal.\n• Upcoming tonight: Bayern Munich vs PSG (Champions League) and Man City vs Chelsea (Premier League).`;

  const words = reply.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (signal?.aborted) return;
    await delay(25);
    if (signal?.aborted) return;
    onEvent("token", { token: (i === 0 ? "" : " ") + words[i] });
  }
  onEvent("done", {});
}
