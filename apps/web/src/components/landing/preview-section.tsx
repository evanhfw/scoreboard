"use client";

import { useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import styles from "./landing.module.css";

const examples = [
  ["I just tuned in. How did it get to 2–1?", "Liverpool equalised in the 49th minute. Nine minutes later, Bukayo Saka cut in from the right and curled the ball into the top corner to restore Arsenal’s lead."],
  ["Which side created better chances?", "Arsenal recorded 13 shots, six on target, compared with Liverpool’s eight shots and three on target. Arsenal also led on expected goals, 1.84 to 0.92."],
  ["What changed in midfield?", "Arsenal used short passes to pull Liverpool’s midfield inside. That left space for Saka to receive the ball on the right."],
];

export function PreviewSection() {
  const [index, setIndex] = useState(0);
  const [question, answer] = examples[index];
  return (
    <section id="preview" className="border-y border-line bg-surface/40">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-2">
        <div>
          <p className="text-xs font-bold tracking-widest text-ai uppercase">AI match demo</p>
          <h2 className="my-4 text-4xl font-bold tracking-tight">Missed the first half?</h2>
          <p className="mb-6 text-muted-foreground">Choose a question to preview an AI answer.</p>
          {examples.map(([q], i) => (
            <button key={q} type="button" onClick={() => setIndex(i)} aria-pressed={index === i}
              className="flex w-full items-center justify-between gap-4 border-t border-line py-4 text-left text-sm text-muted-foreground hover:text-white aria-pressed:text-ai">
              {q}<ArrowUpRight size={17} className="shrink-0" />
            </button>
          ))}
        </div>
        <div aria-live="polite" className={`${styles.answer} min-h-72 rounded-3xl border border-ai/20 bg-surface p-6 sm:p-9`}>
          <div key={question}>
            <p className="mb-6 flex items-center gap-2 text-sm font-semibold text-ai"><Sparkles size={17} /> Scoreboard AI · Arsenal vs Liverpool · 68′</p>
            <h3 className="mb-3 text-lg font-bold">{question}</h3>
            <p className="leading-relaxed text-muted-foreground">{answer}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
