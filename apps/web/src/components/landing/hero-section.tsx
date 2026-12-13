import Link from "next/link";
import { ArrowRight, CirclePlay, Clock3, EyeOff, Tv } from "lucide-react";
import { MatchPreview } from "./match-preview";
import styles from "./landing.module.css";

export function HeroSection() {
  return (
    <section id="top" className="relative overflow-hidden bg-[radial-gradient(ellipse_at_80%_45%,#11332e_0%,transparent_50%)]">
      <div className="mx-auto grid max-w-7xl items-center gap-9 px-5 py-10 sm:px-8 sm:py-20 lg:grid-cols-[.95fr_1.05fr] lg:py-24">
        <div className={styles.copy}>
          <p className="flex items-center gap-3 text-[11px] font-bold tracking-[.1em] sm:text-xs sm:tracking-[.16em] text-live uppercase">
            <span className="h-0.5 w-7 bg-live" /> Your matchday companion
          </p>
          <h1 className="my-6 text-[clamp(2.5rem,12.4vw,3.5rem)] lg:text-[clamp(3rem,6.2vw,5.25rem)] leading-[1.02] font-extrabold tracking-[-.065em] text-white">
            More than<br />the <span className="text-live">score.</span>
          </h1>
          <p className="max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
            Follow live scores, replay the build-up to a goal and catch up on what you missed with AI match summaries.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3 text-sm font-semibold">
            <Link href="/signup" className="inline-flex h-12 items-center gap-3 rounded-xl bg-live px-3 sm:px-5 text-primary-foreground hover:bg-emerald-300">
              Sign up free <ArrowRight size={17} />
            </Link>
            <a href="#story" className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 px-3 sm:px-4 hover:bg-white/5">
              <CirclePlay size={17} /> Try demo
            </a>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-3 gap-y-2 text-[11px] sm:gap-x-5 text-muted-foreground sm:text-sm">
            <span className="flex items-center gap-2"><Clock3 size={15} /> Local times</span>
            <span className="flex items-center gap-2"><Tv size={15} /> TV listings</span>
            <span className="flex items-center gap-2"><EyeOff size={15} /> Spoiler-free</span>
          </div>
        </div>
        <MatchPreview />
      </div>
    </section>
  );
}
