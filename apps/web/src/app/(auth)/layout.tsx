import Link from "next/link";
import { Activity, ArrowLeft, Sparkles } from "lucide-react";
import { AuthTabs } from "./_components/auth-tabs";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-background lg:grid-cols-12">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-surface p-10 lg:col-span-6 lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at center, black 35%, transparent 78%)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 size-96 rounded-full bg-live/15 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-20 right-10 size-72 rounded-full bg-ai/15 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl border border-live/35 bg-live/15 text-live">
              <Activity className="size-5" />
            </span>
            <span className="text-base font-extrabold tracking-tight">PitchPulse</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-white"
          >
            <ArrowLeft className="size-3.5" /> Kembali ke Landing
          </Link>
        </div>

        <div className="relative z-10 my-auto space-y-6 py-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-background/70 px-3 py-1 text-[11px] text-live">
            <span className="live-dot size-1.5 rounded-full bg-live" /> Personalisasi Matchday Kamu
          </div>
          <h2 className="text-3xl leading-tight font-black text-white xl:text-4xl">
            Satu akun untuk sinkronisasi <span className="text-live">Pinned Match</span>, Tim Favorit, &amp; AI Daily
            Brief.
          </h2>

          <div className="max-w-md space-y-3 rounded-2xl border border-line bg-background/80 p-4 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-bold text-live">
                <span className="live-dot size-1.5 rounded-full bg-live" /> LIVE 67&apos; • Liga Super
              </span>
              <span className="text-muted-foreground">📺 Indosiar • Vidio</span>
            </div>
            <div className="flex items-center justify-between text-sm font-bold text-white tabular-nums">
              <span>Persija Jakarta</span>
              <span className="rounded-lg bg-live/20 px-2.5 py-0.5 text-live">2 - 1</span>
              <span>Bali United</span>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-ai/35 bg-ai/[0.06] p-2.5 text-[11px] text-foreground/90">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-ai" />
              <span>AI Brief: Persija mendominasi 57% penguasaan bola dan berpeluang naik ke posisi #1 malam ini.</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-muted-foreground">
          Open-source football superapp • Data sinkronisasi lokal &amp; cloud
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col justify-center px-5 py-8 sm:px-10 lg:col-span-6">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ArrowLeft className="size-4" /> Kembali
            </Link>
            <span className="text-sm font-bold text-live">PitchPulse</span>
          </div>
          <AuthTabs />
          {children}
        </div>
      </div>
    </div>
  );
}
