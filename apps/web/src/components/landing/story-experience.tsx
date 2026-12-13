"use client";

import { LocalKickoff } from "./local-kickoff";
import styles from "./landing.module.css";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { CalendarPlus, Move, Sparkles } from "lucide-react";
import { cn } from "cn";
import { useReducedMotion } from "./use-reduced-motion";
import { chapterPills, storyChapters } from "./story-data";

const MotionLayer = dynamic(() => import("./motion-layer"), { ssr: false });
const PitchScene = dynamic(() => import("./pitch-scene"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-[#080D15]" />,
});

export function StoryExperience() {
  const [chapter, setChapter] = useState(0);
  const [spoilerFree, setSpoilerFree] = useState(true);
  const reduced = useReducedMotion();
  const active = storyChapters[chapter] ?? storyChapters[0];

  const pitch = useRef<HTMLDivElement>(null);

  const jumpToChapter = (index: number) => {
    const card = document.getElementById(`chapter-${index}`);
    if (!card || !pitch.current) return;
    const stacked = !window.matchMedia("(min-width: 64rem)").matches;
    const offset = stacked
      ? parseFloat(getComputedStyle(pitch.current).top) + pitch.current.offsetHeight + 16
      : (window.innerHeight - card.offsetHeight) / 2;
    window.scrollTo({
      top: window.scrollY + card.getBoundingClientRect().top - offset,
      behavior: reduced ? "instant" : "smooth",
    });
  };

  return (
    <section id="story" className="relative border-t border-line/70 py-14 sm:py-16">
      <MotionLayer onChapterChange={setChapter} reduced={reduced} />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 max-w-2xl" data-reveal>
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-widest text-live uppercase">
            <span className="live-dot size-2 rounded-full bg-live" />
            <span>Interactive demo</span>
          </div>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl lg:text-5xl">
            From kick-off to full-time.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Follow Arsenal against Liverpool at the Emirates. Scroll to follow the match, or select a minute to jump straight to the action.
          </p>
          <a href="#features" className="mt-4 inline-block text-sm font-medium text-live hover:underline">Skip demo ↓</a>

        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <div ref={pitch} data-story-pitch className="sticky top-[72px] z-20 order-1 bg-background pb-2 lg:top-20 lg:order-2 lg:col-span-7 lg:pb-0">
            <div className="overflow-hidden rounded-3xl border border-line bg-surface/90 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-line bg-background/85 px-2 py-2 sm:px-5 lg:py-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-lg border border-live/40 bg-live/20 px-2.5 py-1 text-xs font-black text-live tabular-nums">
                    {active.clock}
                  </span>
                  <div>
                    <div className="text-xs leading-none font-bold text-white">{active.phase}</div>
                    <div className="mt-1 hidden text-xs text-muted-foreground sm:block">
                      Arsenal vs Liverpool • Emirates Stadium
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-xl border border-line bg-surface px-1 py-1 sm:gap-2.5 sm:px-3 sm:py-1.5 text-xs font-extrabold tabular-nums">
                  <span className="text-live">ARS</span>
                  <span className="rounded-md bg-background px-2 py-0.5 text-white">{chapter === 3 && spoilerFree ? "–" : active.score}</span>
                  <span className="text-sky-400">LIV</span>
                </div>
              </div>

              <div className="relative h-[clamp(130px,30svh,320px)] overflow-hidden bg-[#080D15] lg:h-[clamp(240px,46vh,430px)]">
                <PitchScene chapter={active} reduced={reduced} />
                <div key={active.index} className={`${styles.callout} pointer-events-none absolute top-3 left-3 max-w-[260px] rounded-2xl border border-live/35 bg-background/85 px-3.5 py-2.5 backdrop-blur-md transition-all duration-300 sm:top-4 sm:left-4`}>
                  <div className="text-xs font-bold tracking-wider text-live uppercase">{chapter === 3 && spoilerFree ? "Score hidden" : active.tag}</div>
                  <p className="mt-0.5 hidden text-xs leading-snug text-foreground/90 sm:block">{chapter === 3 && spoilerFree ? "Reveal the result when you’re ready." : active.callout}</p>
                </div>
                <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-line/70 bg-background/70 px-2.5 py-1 text-xs text-muted-foreground">
                  <Move className="size-3 text-live" /> Drag to rotate
                </div>
              </div>

              <div className="flex flex-col justify-between gap-1.5 border-t border-line bg-background/85 px-2 py-2 lg:py-3 sm:flex-row sm:items-center sm:px-5">
                <div className="grid w-full grid-cols-4 gap-1 sm:w-auto">
                  {chapterPills.map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => jumpToChapter(index)}
                      aria-current={chapter === index ? "step" : undefined}
                      className={cn(
                        "rounded-xl px-0.5 py-2 text-[11px] sm:text-xs font-bold tabular-nums transition sm:px-2",
                        chapter === index
                          ? "bg-live text-primary-foreground"
                          : "border border-line bg-surface text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    xG: <strong className="text-white">{active.xg}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Possession: <strong className="text-live">{active.possession}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="order-2 space-y-12 pb-[20svh] lg:order-1 lg:col-span-5 lg:space-y-24 lg:pb-[26svh]">
            <article
              id="chapter-0"
              data-story-chapter="0"
              className={cn(
                "space-y-3 rounded-3xl border bg-surface p-4 transition duration-400 sm:p-5 lg:space-y-4 lg:p-7",
                chapter === 0 ? "border-live/55 shadow-[0_24px_48px_-24px_rgba(16,185,129,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-xs font-extrabold text-live tabular-nums">
                  00&apos; • PRE-MATCH
                </span>
                <span className="text-xs font-medium text-muted-foreground">Part 1 of 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                When does it kick off?
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Check the kick-off time in your time zone and save the fixture to your calendar.
              </p>
              <div className="space-y-3 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">Emirates Stadium</span>
                  <span className="font-bold text-live tabular-nums"><LocalKickoff /></span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Arsenal are unbeaten in five home games. Can Liverpool break the streak?
                </p>
                <Link
                  href="/signup"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-elevated py-2 text-xs font-semibold text-live transition hover:border-live/40 hover:bg-live/20"
                >
                  <CalendarPlus className="size-3.5" />
                  Sign up to save this match
                </Link>
              </div>
            </article>

            <article
              id="chapter-1"
              data-story-chapter="1"
              className={cn(
                "space-y-3 rounded-3xl border bg-surface p-4 transition duration-400 sm:p-5 lg:space-y-4 lg:p-7",
                chapter === 1 ? "border-live/55 shadow-[0_24px_48px_-24px_rgba(16,185,129,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-xs font-extrabold text-live tabular-nums">
                  <span className="live-dot size-1.5 rounded-full bg-live" /> 34&apos; • FIRST HALF
                </span>
                <span className="text-xs font-medium text-muted-foreground">Part 2 of 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Two matches, one screen.
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Arsenal lead by one while Chelsea and Spurs are level. Open <strong className="text-foreground">Live Wall</strong> to follow both games side by side.
              </p>
              <div className="space-y-2.5 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="live-dot size-1.5 rounded-full bg-live" />
                    <span className="font-bold text-white">ARS 1 - 0 LIV</span>
                    <span className="text-muted-foreground">34&apos;</span>
                  </div>
                  <span className="rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-xs font-semibold text-live">
                    Pinned
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-line/70 pt-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    CHE 1 - 1 TOT <span className="text-muted-foreground/70">29&apos;</span>
                  </span>
                  <span className="rounded border border-line bg-surface px-2 py-0.5 text-xs">
                    Stamford Bridge
                  </span>
                </div>
              </div>
            </article>

            <article
              id="chapter-2"
              data-story-chapter="2"
              className={cn(
                "space-y-3 rounded-3xl border bg-surface p-4 transition duration-400 sm:p-5 lg:space-y-4 lg:p-7",
                chapter === 2
                  ? "border-ai/60 shadow-[0_24px_48px_-24px_rgba(139,92,246,0.25)]"
                  : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-ai/35 bg-ai/10 px-2.5 py-1 text-xs font-extrabold text-ai tabular-nums">
                  68&apos; • REPLAY
                </span>
                <span className="text-xs font-medium text-muted-foreground">Part 3 of 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                What changed after half-time?
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Catch up with an <strong className="text-ai">AI summary</strong> and replay Saka’s strike on the 3D pitch.
              </p>
              <div className="space-y-2.5 rounded-2xl border border-ai/35 bg-ai/[0.06] p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-ai">
                  <Sparkles className="size-3.5" /> AI summary · 68′
                </div>
                <p className="text-xs leading-relaxed text-foreground/90">
                  Liverpool equalised in the 49th minute. Nine minutes later,
                  <strong className="text-white">Bukayo Saka</strong> put Arsenal back in front
                  with a curling shot from the right.
                </p>
              </div>
            </article>

            <article
              id="chapter-3"
              data-story-chapter="3"
              className={cn(
                "space-y-3 rounded-3xl border bg-surface p-4 transition duration-400 sm:p-5 lg:space-y-4 lg:p-7",
                chapter === 3 ? "border-sky-500/55 shadow-[0_24px_48px_-24px_rgba(56,189,248,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2.5 py-1 text-xs font-extrabold text-sky-300 tabular-nums">
                  90+4&apos; • FULL-TIME
                </span>
                <span className="text-xs font-medium text-muted-foreground">Part 4 of 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Saving the replay for later?
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Keep the result hidden until you’ve seen the highlights. Try revealing the final score below.
              </p>
              <div className="space-y-3 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Final score</span>
                  <button
                    type="button"
                    onClick={() => setSpoilerFree((value) => !value)}
                    aria-pressed={!spoilerFree}
                    className="rounded-lg border border-line bg-elevated px-2.5 py-1 text-xs font-semibold text-foreground transition hover:bg-surface"
                  >
                    {spoilerFree ? "Show score" : "Hide score"}
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-3 text-xs font-bold tabular-nums">
                  <span>Arsenal</span>
                  <span
                    className={cn(
                      "rounded-lg bg-live/20 px-2.5 py-0.5 text-live transition",
                      spoilerFree && "blur-[7px] select-none",
                    )}
                  >
                    {spoilerFree ? "– – –" : storyChapters[3].score}
                  </span>
                  <span>Liverpool</span>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
