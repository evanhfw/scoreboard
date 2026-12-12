"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CommandMode = "search" | "ai";

type UIState = {
  spoilerFree: boolean;
  spoilerInitialized: boolean;
  pinned: string[];
  commandOpen: boolean;
  commandMode: CommandMode;
  commandSeed: string;
  waOpen: boolean;
  toggleSpoiler: () => void;
  initSpoiler: (value: boolean) => void;
  togglePin: (matchId: string) => void;
  hydratePins: (matchIds: string[]) => void;
  openCommand: (mode?: CommandMode, seed?: string) => void;
  closeCommand: () => void;
  setCommandMode: (mode: CommandMode) => void;
  openWa: () => void;
  closeWa: () => void;
};

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      spoilerFree: false,
      spoilerInitialized: false,
      pinned: [],
      commandOpen: false,
      commandMode: "search",
      commandSeed: "",
      waOpen: false,
      toggleSpoiler: () => set((s) => ({ spoilerFree: !s.spoilerFree, spoilerInitialized: true })),
      initSpoiler: (value) =>
        set((s) => (s.spoilerInitialized ? s : { spoilerFree: value, spoilerInitialized: true })),
      togglePin: (matchId) =>
        set((s) => ({
          pinned: s.pinned.includes(matchId)
            ? s.pinned.filter((id) => id !== matchId)
            : [...s.pinned, matchId],
        })),
      hydratePins: (matchIds) =>
        set((s) => ({ pinned: Array.from(new Set([...s.pinned, ...matchIds])) })),
      openCommand: (mode = "search", seed = "") =>
        set({ commandOpen: true, commandMode: mode, commandSeed: seed }),
      closeCommand: () => set({ commandOpen: false, commandSeed: "" }),
      setCommandMode: (commandMode) => set({ commandMode }),
      openWa: () => set({ waOpen: true }),
      closeWa: () => set({ waOpen: false }),
    }),
    {
      name: "pitchpulse-ui",
      skipHydration: true,
      partialize: (s) => ({
        spoilerFree: s.spoilerFree,
        spoilerInitialized: s.spoilerInitialized,
        pinned: s.pinned,
      }),
    },
  ),
);
