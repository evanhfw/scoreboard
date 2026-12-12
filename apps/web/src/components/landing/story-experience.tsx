"use client";

import styles from "./landing.module.css";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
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

  const jumpToChapter = (index: number) => {
    setChapter(index);
    document
      .getElementById(`chapter-${index}`)
      ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  };

  return (
    <section id="story" className="relative border-t border-line/70 py-16 sm:py-24">
      <MotionLayer onChapterChange={setChapter} reduced={reduced} />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl" data-reveal>
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-widest text-live uppercase">
            <span className="live-dot size-2 rounded-full bg-live" />
            <span>Contoh pertandingan</span>
          </div>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl lg:text-5xl">
            Persija vs Bali United di JIS
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Geser ke bawah untuk mengikuti jalannya laga. Di lapangan 3D, kamu bisa lihat bagaimana Persija membangun serangan sampai Witan mencetak gol.
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="z-20 order-1 lg:order-2 lg:col-span-7 lg:sticky lg:top-20">
            <div className="overflow-hidden rounded-3xl border border-line bg-surface/90 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-background/85 px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-lg border border-live/40 bg-live/20 px-2.5 py-1 text-xs font-black text-live tabular-nums">
                    {active.clock}
                  </span>
                  <div>
                    <div className="text-xs leading-none font-bold text-white">{active.phase}</div>
                    <div className="mt-1 text-[10px] text-muted-foreground">
                      Persija Jakarta vs Bali United • JIS
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-extrabold tabular-nums">
                  <span className="text-live">PSJ</span>
                  <span className="rounded-md bg-background px-2 py-0.5 text-white">{active.score}</span>
                  <span className="text-sky-400">BAL</span>
                </div>
              </div>

              <div className="relative h-[300px] overflow-hidden bg-[#080D15] sm:h-[380px] lg:h-[430px]">
                <PitchScene chapter={active} reduced={reduced} />
                <div key={active.index} className={`${styles.callout} pointer-events-none absolute top-3 left-3 max-w-[260px] rounded-2xl border border-live/35 bg-background/85 px-3.5 py-2.5 backdrop-blur-md transition-all duration-300 sm:top-4 sm:left-4`}>
                  <div className="text-[10px] font-bold tracking-wider text-live uppercase">{active.tag}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-foreground/90">{active.callout}</p>
                </div>
                <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-line/70 bg-background/70 px-2.5 py-1 text-[10px] text-muted-foreground">
                  <Move className="size-3 text-live" /> Seret untuk memutar lapangan
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 border-t border-line bg-background/85 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                <div className="grid w-full grid-cols-4 gap-1.5 sm:w-auto">
                  {chapterPills.map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => jumpToChapter(index)}
                      aria-current={chapter === index ? "step" : undefined}
                      className={cn(
                        "rounded-xl px-2.5 py-1.5 text-[11px] font-bold tabular-nums transition",
                        chapter === index
                          ? "bg-live text-primary-foreground"
                          : "border border-line bg-surface text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    xG: <strong className="text-white">{active.xg}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Penguasaan bola: <strong className="text-live">{active.possession}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="order-2 space-y-6 lg:order-1 lg:col-span-5 lg:space-y-24 lg:pb-16">
            <article
              id="chapter-0"
              data-story-chapter="0"
              className={cn(
                "space-y-4 rounded-3xl border bg-surface p-6 transition duration-400 sm:p-7",
                chapter === 0 ? "border-live/55 shadow-[0_24px_48px_-24px_rgba(16,185,129,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-xs font-extrabold text-live tabular-nums">
                  00&apos; • SEBELUM LAGA
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">Bagian 1 dari 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Malam ini tayang di mana?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Persija menjamu Bali United pukul <strong className="text-foreground">19.00 WIB</strong>. Kamu bisa nonton di Indosiar atau Vidio. Masih di jalan? Simpan dulu jadwalnya.
              </p>
              <div className="space-y-3 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">📺 Indosiar • Vidio</span>
                  <span className="font-bold text-live tabular-nums">19.00 WIB</span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Persija belum kalah dalam lima laga kandang terakhir. Bisa nggak Bali United memutus tren itu malam ini?
                </p>
                <Link
                  href="/signup"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-elevated py-2 text-xs font-semibold text-live transition hover:border-live/40 hover:bg-live/20"
                >
                  <CalendarPlus className="size-3.5" />
                  Daftar untuk menyimpan jadwal
                </Link>
              </div>
            </article>

            <article
              id="chapter-1"
              data-story-chapter="1"
              className={cn(
                "space-y-4 rounded-3xl border bg-surface p-6 transition duration-400 sm:p-7",
                chapter === 1 ? "border-live/55 shadow-[0_24px_48px_-24px_rgba(16,185,129,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-xs font-extrabold text-live tabular-nums">
                  <span className="live-dot size-1.5 rounded-full bg-live" /> 34&apos; • BABAK PERTAMA
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">Bagian 2 dari 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Arsenal juga main?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Persija sudah unggul satu gol, tapi kamu juga penasaran sama Arsenal vs Liverpool. Buka <strong className="text-foreground">Live Wall</strong> untuk mengikuti dua laga ini berdampingan.
              </p>
              <div className="space-y-2.5 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="live-dot size-1.5 rounded-full bg-live" />
                    <span className="font-bold text-white">PSJ 1 - 0 BAL</span>
                    <span className="text-muted-foreground">34&apos;</span>
                  </div>
                  <span className="rounded-lg border border-live/35 bg-live/15 px-2.5 py-1 text-[11px] font-semibold text-live">
                    📌 Disematkan
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-line/70 pt-2 text-xs text-muted-foreground tabular-nums">
                  <span>
                    ARS 1 - 1 LIV <span className="text-muted-foreground/70">29&apos;</span>
                  </span>
                  <span className="rounded border border-line bg-surface px-2 py-0.5 text-[10px]">
                    Vidio • Champions TV
                  </span>
                </div>
              </div>
            </article>

            <article
              id="chapter-2"
              data-story-chapter="2"
              className={cn(
                "space-y-4 rounded-3xl border bg-surface p-6 transition duration-400 sm:p-7",
                chapter === 2
                  ? "border-ai/60 shadow-[0_24px_48px_-24px_rgba(139,92,246,0.25)]"
                  : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-ai/35 bg-ai/10 px-2.5 py-1 text-xs font-extrabold text-ai tabular-nums">
                  ⚡ 68&apos; • TAYANGAN ULANG
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">Bagian 3 dari 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Baru nyalain TV, kok sudah 2–1?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Kalau kamu ketinggalan awal babak kedua, baca <strong className="text-ai">ringkasan AI</strong> ini dulu. Lalu lihat lagi arah tendangan Witan di lapangan 3D.
              </p>
              <div className="space-y-2.5 rounded-2xl border border-ai/35 bg-ai/[0.06] p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-ai">
                  <Sparkles className="size-3.5" /> Ringkasan AI • Menit ke-68
                </div>
                <p className="text-xs leading-relaxed text-foreground/90">
                  Bali United menyamakan skor di menit ke-49. Tapi skor imbang cuma bertahan sembilan menit.
                  Di menit ke-58, <strong className="text-white">Witan Sulaeman</strong> membawa Persija kembali unggul
                  lewat tendangan melengkung dari kanan.
                </p>
              </div>
            </article>

            <article
              id="chapter-3"
              data-story-chapter="3"
              className={cn(
                "space-y-4 rounded-3xl border bg-surface p-6 transition duration-400 sm:p-7",
                chapter === 3 ? "border-sky-500/55 shadow-[0_24px_48px_-24px_rgba(56,189,248,0.22)]" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2.5 py-1 text-xs font-extrabold text-sky-300 tabular-nums">
                  90+4&apos; • LAGA USAI
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">Bagian 4 dari 4</span>
              </div>
              <h3 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Mau nonton ulang tanpa tahu hasilnya?
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Sembunyikan skor sampai kamu selesai nonton. Coba tombol di bawah ini untuk melihat hasilnya, lalu sembunyikan lagi.
              </p>
              <div className="space-y-3 rounded-2xl border border-line bg-background/85 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Skor akhir</span>
                  <button
                    type="button"
                    onClick={() => setSpoilerFree((value) => !value)}
                    aria-pressed={spoilerFree}
                    className="rounded-lg border border-line bg-elevated px-2.5 py-1 text-[11px] font-semibold text-foreground transition hover:bg-surface"
                  >
                    {spoilerFree ? "Tampilkan skor" : "Sembunyikan skor"}
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-3 text-xs font-bold tabular-nums">
                  <span>Persija Jakarta</span>
                  <span
                    className={cn(
                      "rounded-lg bg-live/20 px-2.5 py-0.5 text-live transition",
                      spoilerFree && "blur-[7px] select-none",
                    )}
                  >
                    2 - 1
                  </span>
                  <span>Bali United</span>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
