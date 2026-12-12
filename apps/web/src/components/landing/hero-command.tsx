"use client";

import styles from "./landing.module.css";
import { TacticalReplay } from "./tactical-replay";
import { useState } from "react";
import { Search, Sparkles, Terminal } from "lucide-react";

type PresetId = "schedule" | "catchup" | "compare";

const presets: { id: PresetId; label: string; query: string }[] = [
  { id: "schedule", label: "📺 Siaran TV", query: "Persija main jam berapa? Tayang di mana?" },
  { id: "catchup", label: "⚡ Ringkasan", query: "Aku baru nonton. Tadi siapa yang cetak gol?" },
  { id: "compare", label: "📊 Peluang", query: "Siapa yang punya peluang lebih bagus?" },
];

export function HeroCommand() {
  const [active, setActive] = useState<PresetId>("schedule");
  const preset = presets.find((item) => item.id === active) ?? presets[0];

  return (
    <div className={`${styles.replay} relative space-y-4 overflow-hidden rounded-3xl border border-line bg-surface/90 p-5 shadow-2xl sm:p-6`}>
      <TacticalReplay />
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Terminal className="size-3.5 text-live" /> Tanya PitchPulse
        </span>
        <span className="rounded-md border border-line bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
          Contoh pertanyaan
        </span>
      </div>

      <div className="flex items-center gap-2.5 rounded-2xl border border-live/40 bg-background px-3.5 py-3">
        <Search className="size-4 shrink-0 text-live" />
        <span className="flex-1 text-xs text-foreground sm:text-sm">{preset.query}</span>
        <span className="shrink-0 rounded-lg border border-ai/35 bg-ai/10 px-2 py-0.5 text-[10px] font-semibold text-ai">
          AI
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {presets.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActive(item.id)}
            aria-pressed={active === item.id}
            className={
              active === item.id
                ? "rounded-xl border border-live/40 bg-live/20 px-2.5 py-1 text-[11px] font-semibold text-live transition"
                : "rounded-xl border border-line bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition hover:text-foreground"
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      <div aria-live="polite" className={`${styles.answer} min-h-[146px] rounded-2xl border border-line bg-background/90 p-4`}>
        {active === "schedule" ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-live">Liga Super Indonesia • Hari Ini</span>
              <span className="text-muted-foreground tabular-nums">19.00 WIB</span>
            </div>
            <div className="flex items-center justify-between text-sm font-extrabold text-foreground">
              <span>Persija Jakarta</span>
              <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-xs text-muted-foreground">VS</span>
              <span>Bali United</span>
            </div>
            <div className="flex items-center justify-between border-t border-line/70 pt-2 text-[11px] text-muted-foreground">
              <span>
                📺 Siaran: <strong className="text-foreground">Indosiar • Vidio</strong>
              </span>
              <span className="font-semibold text-live">JIS, Jakarta</span>
            </div>
          </div>
        ) : null}

        {active === "catchup" ? (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-ai">
              <Sparkles className="size-3.5" /> Ringkasan AI • Menit ke-68
            </div>
            <p className="text-xs leading-relaxed text-foreground/90">
              Persija unggul <strong className="text-live">2–1</strong>. Bali United sempat menyamakan skor
              di menit ke-49. Sembilan menit kemudian, Witan membawa Persija kembali unggul lewat tendangan
              melengkung dari kanan.
            </p>
          </div>
        ) : null}

        {active === "compare" ? (
          <div className="space-y-2.5 tabular-nums">
            <div className="text-[11px] font-bold text-sky-400">Peluang dan tembakan • Menit ke-68</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-live/30 bg-surface p-2.5">
                <div className="text-[10px] text-muted-foreground">Persija (tuan rumah)</div>
                <div className="text-sm font-extrabold text-live">1,84 xG</div>
                <div className="text-[10px] text-foreground/80">13 tembakan • 6 tepat sasaran</div>
              </div>
              <div className="rounded-xl border border-line bg-surface p-2.5">
                <div className="text-[10px] text-muted-foreground">Bali United (tamu)</div>
                <div className="text-sm font-extrabold text-sky-400">0,92 xG</div>
                <div className="text-[10px] text-foreground/80">8 tembakan • 3 tepat sasaran</div>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between border-t border-line/70 pt-2 text-[11px] text-muted-foreground">
        <span>Ikuti ceritanya di bawah</span>
        <a href="#story" className="inline-flex items-center gap-1 font-semibold text-live hover:underline">
          00&apos; → 90+4&apos;
        </a>
      </div>
    </div>
  );
}
