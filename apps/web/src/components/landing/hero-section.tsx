import styles from "./landing.module.css";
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
          <div className={`${styles.copy} space-y-6 text-center lg:col-span-6 lg:text-left`}>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-live">
              <span className="live-dot size-2 rounded-full bg-live" />
              <span>Jadwal bola dalam WIB</span>
            </div>

            <h1 className="text-4xl leading-[1.06] font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
              Tim kamu main malam ini?
              <span className="mt-1 block bg-gradient-to-r from-live via-teal-300 to-ai bg-clip-text text-transparent">
                Ikuti laganya di sini.
              </span>
            </h1>

            <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base lg:mx-0">
              Cek jam main, cari tahu di mana bisa nonton, dan pantau skor langsung.
              Kalau baru sempat nonton besok pagi, <strong className="text-foreground">sembunyikan skornya</strong>{" "}
              dulu biar tetap seru.
            </p>

            <div className="flex flex-col items-center gap-3 pt-1 sm:flex-row lg:justify-start">
              <Button asChild size="lg" className="h-12 w-full rounded-2xl px-6 text-sm font-bold shadow-xl shadow-live/20 sm:w-auto">
                <Link href="/signup">
                  Daftar gratis
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-12 w-full rounded-2xl px-6 text-sm font-semibold sm:w-auto">
                <a href="#story">
                  <ArrowDown className="size-4 text-live" />
                  Lihat contoh laga
                </a>
              </Button>
            </div>

            <div className="mx-auto grid max-w-md grid-cols-3 gap-3 border-t border-line/70 pt-4 text-left lg:mx-0">
              <div>
                <div className="text-xl font-extrabold text-white tabular-nums sm:text-2xl">219</div>
                <div className="text-[11px] text-muted-foreground">Kompetisi</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-live tabular-nums sm:text-2xl">100%</div>
                <div className="text-[11px] text-muted-foreground">Open source</div>
              </div>
              <div>
                <div className="text-xl font-extrabold text-ai tabular-nums sm:text-2xl">&lt;30s</div>
                <div className="text-[11px] text-muted-foreground">Pembaruan skor</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroCommand />
          </div>
        </div>
      </div>
    </section>
  );
}
