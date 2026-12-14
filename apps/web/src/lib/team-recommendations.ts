export interface TeamRecommendation {
  team_id: string;
  name: string;
  short_name: string;
  league_id: string;
  logo_url?: string;
  reason: string;
  score: number;
}

export interface OnboardingTeam {
  id: string;
  name: string;
  short_name: string;
  league_id: string;
  logo_url?: string;
}

export const POPULAR_TEAMS: OnboardingTeam[] = [
  {
    id: "liv",
    name: "Liverpool",
    short_name: "LIV",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/364.png",
  },
  {
    id: "ars",
    name: "Arsenal",
    short_name: "ARS",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/359.png",
  },
  {
    id: "mun",
    name: "Manchester United",
    short_name: "MUN",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/360.png",
  },
  {
    id: "mci",
    name: "Manchester City",
    short_name: "MCI",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/382.png",
  },
  {
    id: "che",
    name: "Chelsea",
    short_name: "CHE",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/363.png",
  },
  {
    id: "tot",
    name: "Tottenham Hotspur",
    short_name: "TOT",
    league_id: "eng.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/367.png",
  },
  {
    id: "rma",
    name: "Real Madrid",
    short_name: "RMA",
    league_id: "esp.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/86.png",
  },
  {
    id: "bar",
    name: "Barcelona",
    short_name: "BAR",
    league_id: "esp.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/83.png",
  },
  {
    id: "atm",
    name: "Atlético Madrid",
    short_name: "ATM",
    league_id: "esp.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/1068.png",
  },
  {
    id: "int",
    name: "Inter Milan",
    short_name: "INT",
    league_id: "ita.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/110.png",
  },
  {
    id: "acm",
    name: "AC Milan",
    short_name: "ACM",
    league_id: "ita.1",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/103.png",
  },
  {
    id: "bay",
    name: "Bayern Munich",
    short_name: "BAY",
    league_id: "uefa.champions",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/132.png",
  },
  {
    id: "psg",
    name: "Paris Saint-Germain",
    short_name: "PSG",
    league_id: "uefa.champions",
    logo_url: "https://a.espncdn.com/i/teamlogos/soccer/500/160.png",
  },
  {
    id: "persib",
    name: "Persib Bandung",
    short_name: "PSB",
    league_id: "idn.1",
  },
  {
    id: "persija",
    name: "Persija Jakarta",
    short_name: "PSJ",
    league_id: "idn.1",
  },
];

type RivalEdge = { target: string; reason: string; weight: number };

const RIVALRY_GRAPH: Record<string, RivalEdge[]> = {
  liverpool: [
    { target: "manchester united", reason: "North-West rival", weight: 100 },
    { target: "arsenal", reason: "Title contender", weight: 92 },
    { target: "manchester city", reason: "Modern title rivalry", weight: 90 },
    { target: "chelsea", reason: "Big Six clash", weight: 82 },
  ],
  arsenal: [
    { target: "tottenham", reason: "North London derby", weight: 100 },
    { target: "chelsea", reason: "London derby", weight: 92 },
    { target: "liverpool", reason: "Title contender", weight: 90 },
    { target: "manchester city", reason: "Title race rival", weight: 88 },
    { target: "manchester united", reason: "Classic EPL rivalry", weight: 82 },
  ],
  "manchester united": [
    { target: "liverpool", reason: "North-West rival", weight: 100 },
    { target: "manchester city", reason: "Manchester derby", weight: 98 },
    { target: "arsenal", reason: "Classic EPL rivalry", weight: 88 },
    { target: "chelsea", reason: "Big Six clash", weight: 80 },
  ],
  "manchester city": [
    { target: "manchester united", reason: "Manchester derby", weight: 100 },
    { target: "liverpool", reason: "Modern title rivalry", weight: 95 },
    { target: "arsenal", reason: "Title race rival", weight: 92 },
    { target: "chelsea", reason: "Big Six clash", weight: 82 },
  ],
  chelsea: [
    { target: "arsenal", reason: "London derby", weight: 98 },
    { target: "tottenham", reason: "London derby", weight: 94 },
    { target: "liverpool", reason: "Big Six clash", weight: 86 },
    { target: "manchester united", reason: "Big Six clash", weight: 82 },
  ],
  tottenham: [
    { target: "arsenal", reason: "North London derby", weight: 100 },
    { target: "chelsea", reason: "London derby", weight: 94 },
    { target: "manchester united", reason: "Big Six clash", weight: 80 },
  ],
  "real madrid": [
    { target: "barcelona", reason: "El Clásico rival", weight: 100 },
    { target: "atlético", reason: "Madrid derby", weight: 95 },
    { target: "bayern", reason: "European classic", weight: 84 },
    { target: "manchester city", reason: "UCL knockout rival", weight: 82 },
  ],
  barcelona: [
    { target: "real madrid", reason: "El Clásico rival", weight: 100 },
    { target: "atlético", reason: "La Liga title rival", weight: 90 },
    { target: "paris saint-germain", reason: "UCL rivalry", weight: 84 },
  ],
  atlético: [
    { target: "real madrid", reason: "Madrid derby", weight: 100 },
    { target: "barcelona", reason: "La Liga title rival", weight: 92 },
  ],
  inter: [
    { target: "ac milan", reason: "Derby della Madonnina", weight: 100 },
    { target: "real madrid", reason: "UCL contender", weight: 80 },
  ],
  "ac milan": [
    { target: "inter", reason: "Derby della Madonnina", weight: 100 },
    { target: "liverpool", reason: "European classic", weight: 82 },
  ],
  bayern: [
    { target: "paris saint-germain", reason: "UCL contender", weight: 92 },
    { target: "real madrid", reason: "European classic", weight: 90 },
  ],
  "paris saint-germain": [
    { target: "barcelona", reason: "UCL rivalry", weight: 92 },
    { target: "bayern", reason: "UCL contender", weight: 90 },
    { target: "real madrid", reason: "UCL contender", weight: 88 },
  ],
  persib: [{ target: "persija", reason: "Super Derby Indonesia", weight: 100 }],
  persija: [{ target: "persib", reason: "Super Derby Indonesia", weight: 100 }],
};

export function computeLocalRecommendations(
  selectedTeamIds: string[],
  followedLeagueIds: string[],
  pool: OnboardingTeam[] = POPULAR_TEAMS,
  limit = 6,
): TeamRecommendation[] {
  const selectedSet = new Set(selectedTeamIds);
  const leagueSet = new Set(followedLeagueIds);
  const selectedTeams = pool.filter((t) => selectedSet.has(t.id));
  const scores = new Map<string, TeamRecommendation>();

  const bump = (team: OnboardingTeam, delta: number, reason: string) => {
    if (selectedSet.has(team.id)) return;
    const prev = scores.get(team.id);
    if (!prev) {
      scores.set(team.id, {
        team_id: team.id,
        name: team.name,
        short_name: team.short_name,
        league_id: team.league_id,
        logo_url: team.logo_url,
        reason,
        score: delta,
      });
      return;
    }
    prev.score += delta;
    if (delta >= 80 && prev.score === delta) prev.reason = reason;
  };

  for (const sel of selectedTeams) {
    const norm = sel.name.toLowerCase();
    for (const [key, edges] of Object.entries(RIVALRY_GRAPH)) {
      if (!norm.includes(key)) continue;
      for (const edge of edges) {
        for (const cand of pool) {
          if (cand.name.toLowerCase().includes(edge.target)) {
            bump(cand, edge.weight, edge.reason);
          }
        }
      }
    }
  }

  const selectedLeagues = new Set(selectedTeams.map((t) => t.league_id));
  for (const cand of pool) {
    if (selectedLeagues.has(cand.league_id)) {
      bump(cand, 35, "Same league");
    } else if (leagueSet.has(cand.league_id)) {
      bump(cand, 20, "From your leagues");
    }
  }

  return [...scores.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}
