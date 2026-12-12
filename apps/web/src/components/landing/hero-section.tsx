import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeroCommand } from "@/components/landing/hero-command";

export function HeroSection() {
  return (
    <section id="top" className="relative overflow-hidden pt-12 pb-16 sm:pt-16 sm:pb-24 lg:pt-20">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse at center, black 35%, transparent 78%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/4 size-96 rounded-full bg-live/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-24 right-1/4 size-80 rounded-full bg-ai/10 blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="space-y-6 text-center lg:col-span-6 lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-live">
              <span className="live-dot size-2 rounded-full bg-live" />
              <span>Matchday OS • Open Source • WIB</span>
            </div>

            <h1 className="text-4xl leading-[1.06] font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
              Lupakan 6 Tab &amp; Spoiler Skor.
              <span className="mt-1 block bg-gradient-to-r from-live via-teal-300 to-ai bg-clip-text text-transparent">
                Satu Layar untuk 90 Menit.
              </span>
            </h1>

            <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base lg:mx-0">
              Nggak perlu lagi bolak-balik situs skor penuh iklan, X/Twitter, jadwal TV lokal, dan tabel statistik.
              Dari <strong className="text-foreground">00&apos; Pre-Match</strong> sampai{" "}
              <strong className="text-foreground">90+4&apos; Full-Time</strong>, PitchPulse menyatukan data live dan AI
              Pundit dalam satu pengalaman bersih.
            </p>

            <div className="flex flex-col items-center gap-3 pt-1 sm:flex-row lg:justify-start">
              <Button asChild size="lg" className="h-12 w-full rounded-2xl px-6 text-sm font-bold shadow-xl shadow-live/20 sm:w-auto">
                <Link href="/signup">
                  Buat Akun Gratis
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-12 w-full rounded-2xl px-6 text-sm font-semibold sm:w-auto">
                <a href="#story">
                  <ArrowDown className="size-4 text-live" />
                  Ikuti Cerita 90 Menit
                </a>
              </Button>
            </div>

            <div className="mx-auto grid max-w-md grid-cols-3 gap-3 border-t border-line/70 pt-4 text-left lg:mx-0">
              <div>
                <div className="text-xl font-extrabold text-white tabular-nums sm:text-2xl">219</div>
                <div className="text-[11px] text-muted-foreground">Kompetisi Global</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-live tabular-nums sm:text-2xl">100%</div>
                <div className="text-[11px] text-muted-foreground">Open Source</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-ai tabular-nums sm:text-2xl">&lt;30s</div>
                <div className="text-[11px] text-muted-foreground">Live Sync &amp; AI</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6" data-reveal>
            <HeroCommand />
          </div>
        </div>
      </div>
    </section>
  );
}
