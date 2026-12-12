import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LandingNav } from "@/components/landing/landing-nav";
import { HeroSection } from "@/components/landing/hero-section";
import { StoryExperience } from "@/components/landing/story-experience";
import { PreviewSection } from "@/components/landing/preview-section";
import { FeaturesSection } from "@/components/landing/features-section";

export const metadata: Metadata = {
  title: "90 Menit dalam Satu Scroll",
  description:
    "Live scores, 2D match tracker, analytics, AI insights, dan smart alerts untuk sepak bola Indonesia dan dunia. Chaos to clarity dalam satu layar.",
};

export default function MarketingHome() {
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px]">
        <div
          data-scroll-progress
          className="h-full w-0 bg-gradient-to-r from-live via-teal-400 to-ai transition-[width] duration-75"
        />
      </div>

      <LandingNav />

      <main>
        <HeroSection />
        <StoryExperience />
        <PreviewSection />
        <FeaturesSection />

        <section id="opensource" className="border-t border-line/70 py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div
              data-reveal
              className="relative space-y-6 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-surface via-surface to-live/10 p-8 text-center sm:p-12"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-background/70 px-3 py-1 text-xs text-foreground/80">
                <ShieldCheck className="size-3.5 text-live" />
                <span>100% Open Source &amp; Self-Hostable</span>
              </div>
              <h2 className="mx-auto max-w-2xl text-2xl font-extrabold tracking-tight sm:text-4xl">
                Siap Pantau Tim Favoritmu Tanpa Ribet?
              </h2>
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
                Pilih klub favoritmu sekarang untuk mendapatkan jadwal otomatis dalam WIB, AI Daily Brief, dan
                pengalaman matchday yang bersih di desktop maupun HP.
              </p>
              <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
                <Button asChild size="lg" className="h-12 w-full rounded-2xl px-7 text-sm font-bold shadow-lg shadow-live/20 sm:w-auto">
                  <Link href="/signup">Daftar Sekarang (Gratis)</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="h-12 w-full rounded-2xl px-7 text-sm font-semibold sm:w-auto">
                  <Link href="/signin">Sudah Punya Akun? Sign In</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground/80">PitchPulse</span>
            <span>• Open-Source Football Superapp</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#top" className="transition hover:text-foreground/80">
              Kembali ke Atas
            </a>
            <Link href="/signin" className="transition hover:text-foreground/80">
              Sign In
            </Link>
            <Link href="/signup" className="transition hover:text-foreground/80">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
