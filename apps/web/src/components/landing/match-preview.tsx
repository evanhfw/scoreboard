"use client";

import { useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { TacticalReplay } from "./tactical-replay";
import { useReducedMotion } from "./use-reduced-motion";
import styles from "./landing.module.css";

const momentum = [4,7,12,9,3,-4,-8,-14,-7,3,9,17,23,14,8,4,-4,-10,-5,4,8,13,8,14,20,26,17,9,4,-6,-13,-18,-9,-5,3,9,13,6,-8,-12,-17,-24,-16,-9,3,8,15,22,13,9,12,18,25,30,19,11,6,-3,-8,-6,6,11,16,9,5,12,19,23];

function Kit({ away = false }: { away?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-9 sm:size-11" fill={away ? "#70c7ff" : "#42e8ac"}>
      <path d="M17 4 8 7 1 18l9 5 3-5v25h22V18l3 5 9-5-7-11-9-3Q24 13 17 4" />
      <path d="M17 4Q24 19 31 4M3 15l9 5m24 0 9-5" fill="none" stroke="#10242c" strokeWidth="2"/>
      <path d={away ? "M16 11h4v32h-4zm12 0h4v32h-4z" : "M13 29 35 13v8L13 37z"} fill="#031820" opacity=".22"/>
      <circle cx="29" cy="15" r="2" fill="white" />
    </svg>
  );
}

export function MatchPreview() {
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  return (
    <div className={`${styles.replay} rounded-3xl border border-white/15 bg-[#101c23] p-4 shadow-2xl sm:p-6`} data-paused={paused}>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Premier League</span>
        <span className="rounded-md bg-white/5 px-2 py-1 font-medium">Simulation</span>
      </div>
      <div className="my-5 grid grid-cols-[1fr_auto_1fr] items-center text-center text-xs font-bold sm:text-base">
        <div className="grid justify-items-center gap-2"><Kit />Arsenal</div>
        <div className="text-3xl tracking-tight tabular-nums sm:text-5xl">
          2 <span className="text-slate-500">–</span> 1
          <div className="mt-2 text-xs font-semibold tracking-normal text-live">2nd half · 68′</div>
        </div>
        <div className="grid justify-items-center gap-2"><Kit away />Liverpool</div>
      </div>
      <TacticalReplay />
      <div className="flex min-h-12 items-center gap-2 text-xs sm:text-sm">
        <RotateCcw size={15} className="text-live" /> Saka’s goal · 58′
        {!reduced && <button type="button" aria-label={paused ? "Play replay" : "Pause replay"} onClick={() => setPaused(!paused)} className="ml-auto rounded-full p-2.5 hover:bg-white/10">
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>}
      </div>
      <div className="border-t border-white/10 pt-4 text-xs text-muted-foreground">Attacking momentum</div>
      <div className="relative my-2 flex h-16 gap-[2px] before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-white/15" aria-hidden>
        {momentum.map((v, i) => <span key={i} className={`relative flex-1 rounded-[1px] ${v > 0 ? "bg-live" : "bg-sky-400"}`} style={{ height: Math.abs(v), top: 32 - Math.max(v, 0) }} />)}
      </div>
      <div className="flex justify-between text-sm font-bold tabular-nums">
        <span className="text-live">57%</span><span className="font-normal text-muted-foreground">Possession</span><span className="text-sky-400">43%</span>
      </div>
    </div>
  );
}
