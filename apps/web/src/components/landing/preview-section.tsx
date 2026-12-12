"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "cn";

const tabs = [
  { id: "momentum", label: "Alur laga" },
  { id: "ai", label: "Tanya AI" },
  { id: "wa", label: "WhatsApp" },
] as const;

type TabId = (typeof tabs)[number]["id"];
const momentumBars = [25, 42, 35, 65, 88, 18, -32, -78, -22, 46, 70, 92, 54];

export function PreviewSection() {
  const [tab, setTab] = useState<TabId>("momentum");

  return (
    <section id="preview" className="border-t border-line/70 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-10 max-w-2xl text-center" data-reveal>
          <span className="text-xs font-semibold tracking-widest text-live uppercase">Demo</span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-4xl">
            Seperti apa rasanya pakai PitchPulse?
          </h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Lihat grafiknya, baca jawaban AI, atau intip contoh pesan yang masuk ke WhatsApp kamu.
          </p>
        </div>

        <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl" data-reveal>
          <div className="flex flex-col gap-3 border-b border-line bg-background/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-rose-500/80" />
              <span className="size-2.5 rounded-full bg-amber-500/80" />
              <span className="size-2.5 rounded-full bg-live/80" />
              <span className="ml-2 font-mono text-[11px] text-muted-foreground">pitchpulse.app/match/psj-bal</span>
            </div>
            <div role="tablist" aria-label="Cuplikan antarmuka" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition",
                    tab === item.id
                      ? "bg-live text-primary-foreground"
                      : "bg-elevated/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div role="tabpanel" className="min-h-[280px] bg-gradient-to-b from-surface to-background p-5 sm:p-8">
            {tab === "momentum" ? (
              <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-live tabular-nums">
                    <span className="live-dot size-2 rounded-full bg-live" /> Live 67&apos; • Jakarta International
                    Stadium
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-line bg-background/70 p-4">
                    <div className="text-sm font-bold">Persija Jakarta</div>
                    <div className="text-2xl font-black text-live tabular-nums">2 - 1</div>
                    <div className="text-sm font-bold">Bali United</div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>📺 Indosiar • Vidio</span>
                    <span className="font-semibold text-live">Penguasaan bola 57% vs 43%</span>
                  </div>
                </div>
                <div className="rounded-2xl border border-line bg-background/70 p-4 lg:col-span-7">
                  <div className="mb-3 flex justify-between text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground">Momentum pertandingan</span>
                    <span>Hijau: PSJ • Biru: BAL</span>
                  </div>
                  <div className="flex h-32 items-center gap-1.5 px-1">
                    {momentumBars.map((value, index) => (
                      <div key={index} className="flex h-full flex-1 flex-col items-center justify-center">
                        <div className="flex h-1/2 w-full items-end justify-center">
                          {value > 0 ? (
                            <div
                              className="w-full rounded-t bg-live/85"
                              style={{ height: `${Math.abs(value) * 0.55}%` }}
                            />
                          ) : null}
                        </div>
                        <div className="h-px w-full bg-line" />
                        <div className="flex h-1/2 w-full items-start justify-center">
                          {value < 0 ? (
                            <div
                              className="w-full rounded-b bg-sky-500/85"
                              style={{ height: `${Math.abs(value) * 0.55}%` }}
                            />
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "ai" ? (
              <div className="mx-auto max-w-2xl space-y-3">
                <div className="flex items-center gap-2.5 rounded-2xl border border-ai/40 bg-background px-4 py-3 text-xs text-foreground/90">
                  <Sparkles className="size-4 text-ai" />
                  <span>&quot;Gimana permainan Persija dibanding Bali United?&quot;</span>
                  <kbd className="ml-auto rounded bg-elevated px-1.5 py-0.5 text-[10px] text-muted-foreground">⌘K</kbd>
                </div>
                <div className="space-y-2.5 rounded-2xl border border-ai/35 bg-ai/[0.06] p-4 text-xs leading-relaxed text-foreground/90">
                  <div className="flex items-center gap-1.5 font-semibold text-ai">
                    <Sparkles className="size-4" /> Jawaban AI
                  </div>
                  <p>
                    Persija lebih sering menguasai bola (57%). Dari 13 tembakan, 6 mengarah ke gawang. Bali United baru mencatat 3 tembakan tepat sasaran dari 8 percobaan.
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1 tabular-nums">
                    <div className="rounded-xl border border-line bg-background/70 p-2.5">
                      <div className="text-[10px] text-muted-foreground">Persija (tuan rumah)</div>
                      <div className="text-sm font-bold text-live">13 tembakan • 6 tepat sasaran</div>
                    </div>
                    <div className="rounded-xl border border-line bg-background/70 p-2.5">
                      <div className="text-[10px] text-muted-foreground">Bali United (tamu)</div>
                      <div className="text-sm font-bold text-sky-400">8 tembakan • 3 tepat sasaran</div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "wa" ? (
              <div className="mx-auto max-w-xl space-y-3">
                <div className="flex items-center justify-between rounded-2xl border border-live/35 bg-background/70 p-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="live-dot size-2.5 rounded-full bg-live" />
                    <div>
                      <div className="text-xs font-bold text-white">Pesan dari PitchPulse</div>
                      <div className="text-[11px] text-muted-foreground">Skor masih imbang setelah menit ke-75</div>
                    </div>
                  </div>
                  <span className="rounded bg-live/20 px-2 py-0.5 text-[10px] font-semibold text-live">VIP</span>
                </div>
                <div className="space-y-1.5 rounded-2xl border border-line bg-elevated/70 p-4 text-xs text-foreground/90">
                  <div className="text-[10px] font-semibold text-live">WhatsApp • 22.18 WIB</div>
                  <p>
                    <strong>⚡ Menit ke-76</strong> • Man City dan Chelsea masih imbang 1–1.
                    Masih sempat nonton di Vidio atau Champions TV.
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
