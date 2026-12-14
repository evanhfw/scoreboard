import { expect, test } from "@playwright/test";
import { timeline } from "../src/app/(dashboard)/matches/[id]/share/timeline";
import type { MatchDetail } from "../src/lib/types";

function fixture(minute: string) {
  return {
    match: {
      minute,
      momentum: Array.from({ length: 18 }, (_, i) => ({ minute: 5 * (i + 1), value: i % 2 ? -10 : 20 })),
    },
    events: [
      { event_type: "goal", minute: "19'", side: "home" },
      { event_type: "red", minute: "45+2'", side: "away" },
      { event_type: "goal", minute: "61'", side: "home" },
      { event_type: "goal", minute: "70'", side: "away" },
    ],
  } as MatchDetail;
}

test("markers share the centre of the corresponding five-minute bar", () => {
  const { bars, markers } = timeline(fixture("67'"));
  expect(bars).toHaveLength(13);
  expect(bars[0].width).toBeCloseTo((1000 / 18) * 0.8);
  expect(bars.at(-1)?.end).toBe(65);
  expect(markers.map((m) => m.x)).toEqual([bars[3].x, bars[8].x, bars[12].x]);
  expect(markers[1].red).toBe(true);
  expect(markers[1].y).toBeGreaterThan(0);
});

test("half time includes added-time events and excludes future samples", () => {
  expect(timeline(fixture("45+1'")).markers).toHaveLength(1);
  const { bars, markers } = timeline(fixture("HT"));
  expect(bars).toHaveLength(9);
  expect(markers).toHaveLength(2);
});

test("one-minute samples keep one stroke each", () => {
  const detail = fixture("3'");
  detail.match.momentum = [1, 2, 3, 4].map(minute => ({ minute, value: minute }));
  expect(timeline(detail).bars.map(b => b.end)).toEqual([1, 2, 3]);
});
