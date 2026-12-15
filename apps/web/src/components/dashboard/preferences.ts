import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LeagueRef } from "@/lib/types";

export interface CuratedLeague {
  id: string;
  label: string;
  flag: string;
  broadcast: string;
}

export const INITIAL_LEAGUES_COUNT = 12;

export const competitions: CuratedLeague[] = [
  { id: "eng.1", label: "Premier League", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast: "Vidio • Champions TV" },
  { id: "uefa.champions", label: "UEFA Champions League", flag: "🇪🇺", broadcast: "SCTV • Vidio" },
  { id: "idn.1", label: "Liga Super Indonesia", flag: "🇮🇩", broadcast: "Indosiar • Vidio" },
  { id: "esp.1", label: "La Liga", flag: "🇪🇸", broadcast: "beIN Sports • Vidio" },
  { id: "ita.1", label: "Serie A", flag: "🇮🇹", broadcast: "Vidio • beIN Sports" },
  { id: "ger.1", label: "Bundesliga", flag: "🇩🇪", broadcast: "Vision+ • RCTI" },
  { id: "fra.1", label: "Ligue 1", flag: "🇫🇷", broadcast: "beIN Sports • Vidio" },
  { id: "uefa.europa", label: "UEFA Europa League", flag: "🇪🇺", broadcast: "SCTV • Vidio" },
  { id: "eng.fa", label: "FA Cup", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast: "beIN Sports • Vidio" },
  { id: "ned.1", label: "Eredivisie", flag: "🇳🇱", broadcast: "Kompas TV • Vidio" },
  { id: "ksa.1", label: "Saudi Pro League", flag: "🇸🇦", broadcast: "SPOTV • Vidio" },
  { id: "usa.1", label: "Major League Soccer", flag: "🇺🇸", broadcast: "Apple TV" },
  { id: "por.1", label: "Liga Portugal", flag: "🇵🇹", broadcast: "Mola • Vidio" },
  { id: "eng.2", label: "English Championship", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast: "Vidio" },
  { id: "uefa.europa.conf", label: "UEFA Conference League", flag: "🇪🇺", broadcast: "Vidio" },
  { id: "eng.league_cup", label: "Carabao Cup", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast: "Vidio" },
  { id: "esp.copa_del_rey", label: "Copa del Rey", flag: "🇪🇸", broadcast: "RCTI • Vision+" },
  { id: "afc.champions", label: "AFC Champions League Elite", flag: "🌏", broadcast: "RCTI • Vision+" },
  { id: "jpn.1", label: "J1 League", flag: "🇯🇵", broadcast: "YouTube J.League" },
  { id: "bra.1", label: "Brazilian Serie A", flag: "🇧🇷", broadcast: "Vidio" },
];

export const TOP_12_LEAGUES = competitions.slice(0, INITIAL_LEAGUES_COUNT);

export const LEAGUE_PRESETS = [
  { label: "Top 5 Europe", ids: ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1"] },
  { label: "Indonesia & Asia", ids: ["idn.1", "afc.champions", "jpn.1", "ksa.1"] },
] as const;

export function resolveLeagueName(
  id: string,
  catalog?: LeagueRef[],
  explicitName?: string | null,
): string {
  const trimmed = explicitName?.trim();
  if (trimmed && trimmed !== id) return trimmed;
  const curated = competitions.find((c) => c.id === id)?.label;
  if (curated) return curated;
  const fromCatalog = catalog?.find((c) => c.id === id)?.name?.trim();
  if (fromCatalog && fromCatalog !== id) return fromCatalog;
  return "Competition";
}

export function resolveLeagueFlag(id: string, catalog?: LeagueRef[], explicitFlag?: string | null): string {
  return explicitFlag || competitions.find((c) => c.id === id)?.flag || catalog?.find((c) => c.id === id)?.flag || "⚽";
}

type Preferences = {
  compact: boolean;
  featured: boolean;
  rail: boolean;
  leagues: string[];
  collapsed: string[];
  layout: 1 | 2 | 4;
  order: string[];
};

type Settings = Preferences & { change: (patch: Partial<Preferences>) => void };

export const usePreferences = create<Settings>()(
  persist(
    (set) => ({
      compact: false,
      featured: true,
      rail: true,
      leagues: ["eng.1", "uefa.champions", "esp.1"],
      collapsed: [],
      layout: 4,
      order: [],
      change: (patch) => set(patch),
    }),
    { name: "rondo-layout", skipHydration: true },
  ),
);

export function toggleItem(items: string[], item: string) {
  return items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
}
