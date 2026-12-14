import { create } from "zustand";
import { persist } from "zustand/middleware";

export const competitions = [
  { id: "eng.1", label: "Premier League", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", broadcast: "Vidio • Champions TV" },
  { id: "uefa.champions", label: "Champions League", flag: "🇪🇺", broadcast: "SCTV • Vidio" },
  { id: "esp.1", label: "La Liga", flag: "🇪🇸", broadcast: "beIN Sports • Vidio" },
  { id: "ita.1", label: "Serie A", flag: "🇮🇹", broadcast: "Vidio • beIN Sports" },
  { id: "idn.1", label: "Liga Super Indonesia", flag: "🇮🇩", broadcast: "Indosiar • Vidio" },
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
