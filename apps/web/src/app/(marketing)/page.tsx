import { social } from "@/lib/share";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { LandingNav } from "@/components/landing/landing-nav";
import { HeroSection } from "@/components/landing/hero-section";
import { StoryExperience } from "@/components/landing/story-experience";
import { PreviewSection } from "@/components/landing/preview-section";
import { FeaturesSection } from "@/components/landing/features-section";
import styles from "@/components/landing/landing.module.css";

export async function generateMetadata() {
  const title = "Live football scores and match stats";
  const description = "Follow live scores, explore match stats and catch up with AI summaries. Kick-off times adjust to your time zone.";
  return { title, description, ...await social("Scoreboard — More than the score.", description) };
}

const questions = [
  ["Is Scoreboard free?", "You can create an account for free. Some features, including WhatsApp alerts, are reserved for VIP members."],
  ["Can I watch live matches here?", "Scoreboard provides scores, stats and broadcast details. To watch a match, visit the official broadcaster in your region."],
  ["How do I avoid spoilers?", "Turn on spoiler-free mode to hide final scores. Reveal the result when you’re ready."],
  ["Is this a live match?", "No. The scores, replays and AI answers on this page are simulated examples."],
];

export default function MarketingHome() {
  return (
    <div className={`${styles.page} relative min-h-dvh overflow-x-clip`}>
      <div data-scroll-progress className="pointer-events-none fixed top-0 z-50 h-0.5 w-0 bg-live" />
      <LandingNav />
      <main>
        <HeroSection />
        <StoryExperience />
        <FeaturesSection />
        <PreviewSection />
        <section id="faq" className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="mb-8 text-3xl font-bold tracking-tight">Frequently asked questions</h2>
          {questions.map(([question, answer]) => (
            <details key={question} className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-semibold">
                {question}<Plus size={18} className="shrink-0 text-live group-open:rotate-45" />
              </summary>
              <p className="pb-6 leading-relaxed text-muted-foreground">{answer}</p>
            </details>
          ))}
        </section>
        <section className="border-t border-line bg-linear-to-t from-live/10 px-5 py-20 text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-5xl">Ready for kick-off?</h2>
          <p className="my-6 text-muted-foreground">Follow your favourite teams with Scoreboard.</p>
          <Link href="/signup" className="inline-flex items-center gap-3 rounded-xl bg-live px-6 py-3 font-semibold text-primary-foreground hover:bg-emerald-300">
            Sign up free <ArrowRight size={18} />
          </Link>
        </section>
      </main>
      <footer className="mx-auto flex max-w-7xl flex-wrap items-center gap-6 px-5 py-8 text-sm text-muted-foreground sm:px-8">
        <a href="#top" className="mr-auto flex items-center gap-2 font-bold text-white"><img src="/icons/scoreboard.svg" alt="" width="26" height="26" />Scoreboard</a>
        <a href="#faq" className="hover:text-white">FAQ</a>
        <Link href="/signin" className="hover:text-white">Sign in</Link>
        <a href="/status" className="hover:text-white">Service status</a>
      </footer>
    </div>
  );
}
