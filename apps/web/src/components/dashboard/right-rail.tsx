"use client";

import Link from "next/link";
import { Bot, Sparkles } from "lucide-react";
import { useUI } from "@/stores/ui";
import { useDailyBrief } from "./queries";
import { PinnedRail } from "./pinned";
import { Skeleton } from "@/components/ui/skeleton";

const PRESETS = [
  "Jadwal Big Match malam ini WIB?",
  "Bandingin performa Persija vs Bali United",
  "Kapan Arsenal main lagi?",
];

export function RightRail({ canUseAi }: { canUseAi: boolean }) {
  const openCommand = useUI((s) => s.openCommand);
  const { data: brief, isPending } = useDailyBrief(canUseAi);

  return (
    <>
      <PinnedRail />

      {canUseAi && (
        <section className="rounded-2xl border border-ai/35 bg-gradient-to-br from-ai/10 to-ai-2/5 p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-ai" />
            <div>
              <div className="text-xs font-semibold text-violet-200">AI Daily Brief</div>
              <div className="text-[10px] text-violet-300/75">
                {brief?.date ? `Ringkasan ${brief.date}` : "Sorotan matchday hari ini"}
              </div>
            </div>
          </div>
          {isPending ? (
            <div className="mt-3 space-y-2">
              <Skeleton className="h-3 w-full bg-ai/10" />
              <Skeleton className="h-3 w-4/5 bg-ai/10" />
              <Skeleton className="h-3 w-3/5 bg-ai/10" />
            </div>
          ) : brief?.briefs.length ? (
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-foreground/95">
              {brief.briefs.slice(0, 3).map((b) => (
                <li key={b.team_id} className="flex gap-2">
                  <span className="mt-0.5 text-ai">•</span>
                  <span>
                    <strong className="font-semibold">{b.team_name}:</strong> {b.content}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Follow tim favoritmu untuk mendapatkan brief harian yang dipersonalisasi.
            </p>
          )}
          <Link
            href="/matches"
            className="mt-3 inline-flex text-[11px] font-medium text-violet-300 hover:underline"
          >
            Lihat matchday →
          </Link>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <Bot className="size-4 text-ai" />
          <h2 className="text-sm font-semibold">Tanya AI Copilot</h2>
        </div>
        <div className="space-y-2">
          {PRESETS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => openCommand("ai", q)}
              className="w-full rounded-xl border border-border bg-elevated/70 px-3 py-2 text-left text-xs text-foreground/90 transition-colors hover:bg-elevated"
            >
              “{q}”
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
