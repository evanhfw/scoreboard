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
    phase: "Starting line-ups",
    score: "0 - 0",
    tag: "4-3-3 vs 4-2-3-1",
    callout:
      "Arsenal start with a front three. Liverpool play with a lone striker.",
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
    phase: "First half",
    score: "1 - 0",
    tag: "Arsenal press forward",
    callout:
      "Short passes draw Liverpool inside and open space on the right.",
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
    phase: "Goal replay",
    score: "2 - 1",
    tag: "Bukayo Saka (58′)",
    callout:
      "Saka cuts inside and curls the ball into the top corner.",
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
    phase: "Full-time",
    score: "2 - 1",
    tag: "Arsenal win at home",
    callout:
      "Saka’s strike proves decisive at the Emirates.",
    xg: "2.12 — 1.05",
    possession: "57%",
    camPos: [0, 8.6, 4.2],
    camLook: [0, 0, 0],
    showPassNet: false,
    showShotArc: false,
    showHeatZone: true,
  },
];

export const chapterPills = ["00' Start", "34' Live", "68' Recap", "90+4' FT"];
