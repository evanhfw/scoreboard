import { create } from "zustand";
import { persist } from "zustand/middleware";

export const competitions = [
  { id: "eng.1", label: "Premier League", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿" },
  { id: "uefa.champions", label: "Champions League", flag: "🇪🇺" },
  { id: "esp.1", label: "La Liga", flag: "🇪🇸" },
  { id: "ita.1", label: "Serie A", flag: "🇮🇹" },
  { id: "idn.1", label: "Liga Super Indonesia", flag: "🇮🇩" },
];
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
