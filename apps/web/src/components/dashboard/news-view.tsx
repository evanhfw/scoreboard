"use client";

import { useState } from "react";
import Link from "next/link";
import { Newspaper, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyBox } from "./bits";

const CATEGORIES = ["All", "Match Report", "Preview", "Injury Update", "Transfer Rumor"];

const ITEMS = [
  {
    id: "n1",
    category: "Match Report",
    tag: "AI Digest",
    source: "Scoreboard Editorial",
    time: "12 min ago",
    title: "How Arsenal found space against Liverpool",
    summary: "Short passes drew Liverpool inside, giving Saka room to cut in from the right and restore Arsenal’s lead.",
    href: "/leagues/eng.1",
    cta: "View Premier League table",
  },
  {
    id: "n2",
    category: "Preview",
    tag: "Match Preview",
    source: "Scoreboard Analytics",
    time: "38 min ago",
    title: "A midfield battle at Stamford Bridge",
    summary: "Chelsea and Spurs both press high. Watch how quickly each side moves the ball after winning it back.",
    href: "/matches",
    cta: "View fixtures",
  },
  {
    id: "n3",
    category: "Injury Update",
    tag: "Squad",
    source: "Scoreboard Newsroom",
    time: "1 hr ago",
    title: "Two wingers return to full training",
    summary: "Both wide players completed the final session and could be available for selection.",
    href: "/matches",
    cta: "Upcoming matches",
  },
  {
    id: "n4",
    category: "Transfer Rumor",
    tag: "Rumor",
    source: "Scoreboard Newsroom",
    time: "2 hr ago",
    title: "Scouts track a young midfielder",
    summary: "Scouts are assessing how the midfielder progresses the ball and competes in the air.",
    href: "/leagues/eng.1",
    cta: "View league leaders",
  },
  {
    id: "n5",
    category: "Match Report",
    tag: "AI Digest",
    source: "Scoreboard Editorial",
    time: "3 hr ago",
    title: "How a high line protected a clean sheet",
    summary: "The full-backs moved in step with the centre-backs to catch runners offside.",
    href: "/matches",
    cta: "Match centre",
  },
  {
    id: "n6",
    category: "Preview",
    tag: "FDR",
    source: "Scoreboard Analytics",
    time: "4 hr ago",
    title: "Three top-four opponents in five matches",
    summary: "A busy run of fixtures could force the manager to rotate the starting eleven.",
    href: "/leagues/eng.1",
    cta: "View league",
  },
];

export function NewsView() {
  const [category, setCategory] = useState("All");
  const items = category === "All" ? ITEMS : ITEMS.filter((i) => i.category === category);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Newspaper className="size-5 text-live" /> Curated News & AI Digest
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Sample stories and analysis from the
          Scoreboard newsroom.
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
          Arsenal face Liverpool in our matchday simulation.
          Follow the action alongside Chelsea vs Spurs
          in Live Wall.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyBox
          icon={<Newspaper className="size-7" />}
          title="No articles in this category"
          description="Try a different category."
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
