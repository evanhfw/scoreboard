"use client";

import { useState } from "react";
import Link from "next/link";
import { Newspaper, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyBox } from "./bits";

const CATEGORIES = ["Semua", "Match Report", "Preview", "Injury Update", "Transfer Rumor"];

const ITEMS = [
  {
    id: "n1",
    category: "Match Report",
    tag: "AI Digest",
    source: "PitchPulse Editorial",
    time: "12 menit lalu",
    title: "Tren papan atas Liga Super memanas jelang rangkaian laga tengah pekan",
    summary:
      "Persija dan Bali United sama-sama membawa rekor tak terkalahkan dalam lima laga. Lini belakang Persija hanya kebobolan 11 gol musim ini, sementara Bali United menjadi tim paling produktif dengan 32 gol.",
    href: "/leagues/idn.1",
    cta: "Lihat klasemen Liga Super",
  },
  {
    id: "n2",
    category: "Preview",
    tag: "Match Preview",
    source: "PitchPulse Analytics",
    time: "38 menit lalu",
    title: "Big Match dini hari: tempo tinggi dan duel lini tengah jadi kunci",
    summary:
      "Dua tim dengan pressing intensity tertinggi di liga akan bertemu. Data lima laga terakhir menunjukkan keduanya sama-sama kuat dalam transisi cepat setelah kehilangan bola.",
    href: "/matches",
    cta: "Buka jadwal matchday",
  },
  {
    id: "n3",
    category: "Injury Update",
    tag: "Skuad",
    source: "PitchPulse Newsroom",
    time: "1 jam lalu",
    title: "Dua pemain kunci kembali berlatih penuh sebelum kick-off",
    summary:
      "Sesi latihan terakhir menunjukkan pemulihan penuh untuk duo sayap. Pelatih menyebut mereka masuk dalam pertimbangan starting XI tanpa risiko tambahan.",
    href: "/matches",
    cta: "Cek laga terdekat",
  },
  {
    id: "n4",
    category: "Transfer Rumor",
    tag: "Rumor",
    source: "PitchPulse Newsroom",
    time: "2 jam lalu",
    title: "Klub papan atas memantau gelandang muda dengan kontrak berakhir 2027",
    summary:
      "Pemantauan dilakukan lewat data progresi bola dan duel udara. Belum ada pembicaraan resmi, tetapi kebutuhan regenerasi lini tengah menjadi prioritas musim depan.",
    href: "/leagues/eng.1",
    cta: "Lihat leaderboard Premier League",
  },
  {
    id: "n5",
    category: "Match Report",
    tag: "AI Digest",
    source: "PitchPulse Editorial",
    time: "3 jam lalu",
    title: "Bagaimana clean sheet tercipta: analisis garis pertahanan tinggi",
    summary:
      "Tim dengan garis pertahanan paling agresif mencatat angka offside tertinggi di liga, tetapi juga kebobolan paling sedikit dari situasi terbuka. Koordinasi bek sayap jadi faktor utama.",
    href: "/matches",
    cta: "Lihat match center",
  },
  {
    id: "n6",
    category: "Preview",
    tag: "FDR",
    source: "PitchPulse Analytics",
    time: "4 jam lalu",
    title: "Jadwal sulit menanti: tiga dari lima laga berikutnya melawan tim top empat",
    summary:
      "Kalender padat dan rotasi skuad akan menentukan peringkat akhir. Tim dengan kedalaman skuad lebih baik berada di posisi lebih aman berdasarkan model fixture difficulty.",
    href: "/leagues/eng.1",
    cta: "Buka halaman liga",
  },
];

export function NewsView() {
  const [category, setCategory] = useState("Semua");
  const items = category === "Semua" ? ITEMS : ITEMS.filter((i) => i.category === category);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Newspaper className="size-5 text-live" /> Curated News & AI Digest
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Agregasi editorial yang di-tag ke klub dan liga. Sumber berita eksternal menyusul di
          integrasi berikutnya.
        </p>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              category === c
                ? "border-live bg-live font-semibold text-emerald-950"
                : "border-border bg-card text-foreground/80 hover:bg-elevated",
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-ai/35 bg-gradient-to-br from-ai/10 to-ai-2/5 p-4">
        <div className="mb-1.5 flex items-center gap-2">
          <Sparkles className="size-4 text-ai" />
          <span className="text-xs font-semibold text-violet-200">AI Daily Digest</span>
        </div>
        <p className="text-xs leading-relaxed text-foreground/90">
          Matchday hari ini menampilkan laga papan atas dengan implikasi langsung pada perebutan
          posisi pertama. Pantau pertandingan berjalan lewat Live Wall; semua skor dan momentum
          tersinkron otomatis lewat SSE.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyBox
          icon={<Newspaper className="size-7" />}
          title="Belum ada artikel di kategori ini"
          description="Kategori lain tetap tersedia. Integrasi RSS akan mengisi feed ini secara otomatis."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <article key={n.id} className="space-y-2.5 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-ai/35 bg-ai/10 px-2 py-0.5 font-medium text-violet-300">
                    {n.tag}
                  </span>
                  <span className="text-muted-foreground">{n.source}</span>
                </div>
                <span className="shrink-0 text-muted-foreground">{n.time}</span>
              </div>
              <h2 className="text-sm font-semibold leading-snug text-foreground">{n.title}</h2>
              <p className="text-xs leading-relaxed text-foreground/75">{n.summary}</p>
              <Link
                href={n.href}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-live hover:underline"
              >
                {n.cta} <span aria-hidden>→</span>
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
