import { asMomentum } from "@/components/dashboard/format";
import type { MatchDetail } from "@/lib/types";

function clock(label: string) {
  const parts = String(label).match(/(\d+)(?:['′]?\s*\+\s*(\d+))?/);
  return { minute: Number(parts?.[1] || 0), added: Number(parts?.[2] || 0) };
}

export function timeline({ match, events }: MatchDetail) {
  const half = /^(HT|half[ -]?time)$/i.test(match.minute);
  const now = half ? { minute: 45, added: Infinity } : clock(match.minute);
  const scale = 1000 / (now.minute > 90 ? 120 : 90);
  function visible(time: ReturnType<typeof clock>) {
    return (
      time.minute > 0 && (time.minute < now.minute || (time.minute === now.minute && time.added <= now.added))
    );
  }

  // Each sample describes the interval ending at its minute, not a single pixel.
  const samples = asMomentum(match.momentum)
    .map((p) => ({ time: clock(p.label), value: p.value }))
    .filter((p) => visible(p.time))
    .sort((a, b) => a.time.minute - b.time.minute);
  const peak = Math.max(1, ...samples.map((p) => Math.abs(p.value)));
  const gaps = samples
    .map((p, i) => p.time.minute - (samples[i - 1]?.time.minute ?? 0))
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  const step = Math.min(5, gaps[Math.floor(gaps.length / 2)] || 1);
  const bars = samples
    .map((p, i) => {
      const end = p.time.minute;
      const start = Math.max(end - step, samples[i - 1]?.time.minute ?? 0);
      const width = (end - start) * scale;
      return {
        start,
        end,
        x: ((start + end) * scale) / 2,
        width: width * 0.8,
        height: Math.round((36 * p.value) / peak),
      };
    })
    .filter((b) => b.width > 0);

  const markers = (events || [])
    .filter((e) => ["goal", "own_goal", "red", "red_card"].includes(e.event_type))
    .filter((e) => visible(clock(e.minute)))
    .map((e) => {
      const { minute } = clock(e.minute);
      const bar = bars.find((b) => minute > b.start && minute <= b.end);
      const sign = e.side === "home" ? 1 : -1;
      const y = -sign * (19 + Math.max(0, sign * (bar?.height ?? 0)));
      return { x: bar?.x ?? minute * scale, y, red: e.event_type.startsWith("red") };
    });
  return { half, bars, markers };
}
