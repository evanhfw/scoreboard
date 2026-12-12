export type StoryChapter = {
  index: number;
  clock: string;
  phase: string;
  score: string;
  tag: string;
  callout: string;
  xg: string;
  possession: string;
  camPos: [number, number, number];
  camLook: [number, number, number];
  showPassNet: boolean;
  showShotArc: boolean;
  showHeatZone: boolean;
};

export const storyChapters: StoryChapter[] = [
  {
    index: 0,
    clock: "00'",
    phase: "PRE-MATCH • LINEUP",
    score: "0 - 0",
    tag: "Formasi 4-3-3 vs 4-2-3-1",
    callout:
      "Pemain siap kick-off di JIS. Cek jadwal tayang lokal & simpan ke kalender.",
    xg: "0.00 — 0.00",
    possession: "50%",
    camPos: [0.4, 6.2, 7.4],
    camLook: [0, 0, 0.2],
    showPassNet: false,
    showShotArc: false,
    showHeatZone: false,
  },
  {
    index: 1,
    clock: "34'",
    phase: "FIRST HALF • HIGH PRESS",
    score: "1 - 0",
    tag: "Passing Network • Persija Menekan",
    callout:
      "Sirkulasi segitiga lini tengah Persija membuka ruang di sisi kanan. Laga ini ter-pin di Live Wall.",
    xg: "0.94 — 0.38",
    possession: "54%",
    camPos: [-2.2, 5.5, 6.2],
    camLook: [0.6, 0, 0],
    showPassNet: true,
    showShotArc: false,
    showHeatZone: false,
  },
  {
    index: 2,
    clock: "68'",
    phase: "TURNING POINT • GOAL ARC",
    score: "2 - 1",
    tag: "⚡ Shot Arc: Witan Sulaeman (58')",
    callout:
      "Tembakan melengkung xG 0.34 menembus pojok atas! AI Catch Me Up merangkumnya dalam 10 detik.",
    xg: "1.84 — 0.92",
    possession: "57%",
    camPos: [3.1, 3.9, 4.8],
    camLook: [2.4, 0.3, -0.2],
    showPassNet: true,
    showShotArc: true,
    showHeatZone: false,
  },
  {
    index: 3,
    clock: "90+4'",
    phase: "FULL TIME • TACTICAL RECAP",
    score: "2 - 1",
    tag: "Dominasi Zona Akhir & AI Recap",
    callout:
      "Peluit akhir berbunyi. Skor tetap aman di Spoiler-Free Mode sampai kamu siap nonton highlight.",
    xg: "2.12 — 1.05",
    possession: "57%",
    camPos: [0, 8.6, 4.2],
    camLook: [0, 0, 0],
    showPassNet: false,
    showShotArc: false,
    showHeatZone: true,
  },
];

export const chapterPills = ["00' Pre", "34' Live", "68' Gol", "90+4' FT"];
