"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { FDRFixture, PlayerStat } from "@/lib/types";
import { fdrColor, type MomentumPoint } from "./format";

const momentumConfig = { value: { label: "Momentum", color: "#10B981" } } satisfies ChartConfig;

export function MomentumChart({ points }: { points: MomentumPoint[] }) {
  return (
    <ChartContainer config={momentumConfig} className="h-44 w-full">
      <BarChart data={points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#1F2937" strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tick={{ fill: "#94A3B8", fontSize: 10 }}
          interval="preserveStartEnd"
        />
        <YAxis hide domain={[-100, 100]} />
        <ReferenceLine y={0} stroke="#334155" />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent hideLabel />}
        />
        <Bar dataKey="value" radius={[3, 3, 3, 3]} maxBarSize={22}>
          {points.map((p, i) => (
            <Cell key={`${p.label}-${i}`} fill={p.value < 0 ? "#38BDF8" : "#10B981"} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const progressionConfig = {
  points: { label: "Poin", color: "#10B981" },
} satisfies ChartConfig;

export function ProgressionChart({
  data,
}: {
  data: { matchday: number; points: number }[];
}) {
  return (
    <ChartContainer config={progressionConfig} className="h-48 w-full">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="progression-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="#1F2937" strokeDasharray="3 3" />
        <XAxis
          dataKey="matchday"
          tickLine={false}
          axisLine={false}
          tick={{ fill: "#94A3B8", fontSize: 10 }}
          tickFormatter={(v: number) => `MD${v}`}
        />
        <YAxis
          width={28}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "#94A3B8", fontSize: 10 }}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Area
          type="monotone"
          dataKey="points"
          stroke="#10B981"
          strokeWidth={2}
          fill="url(#progression-fill)"
        />
      </AreaChart>
    </ChartContainer>
  );
}

const fdrConfig = { difficulty: { label: "Kesulitan", color: "#10B981" } } satisfies ChartConfig;

export function FDRChart({ fixtures }: { fixtures: FDRFixture[] }) {
  const data = fixtures.slice(0, 6).map((f) => ({
    opponent: f.opponent.short_name || f.opponent.name,
    difficulty: f.difficulty,
  }));
  return (
    <ChartContainer config={fdrConfig} className="h-36 w-full">
      <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#1F2937" strokeDasharray="3 3" />
        <XAxis
          dataKey="opponent"
          tickLine={false}
          axisLine={false}
          tick={{ fill: "#94A3B8", fontSize: 10 }}
        />
        <YAxis domain={[0, 5]} width={20} ticks={[1, 3, 5]} tick={{ fill: "#94A3B8", fontSize: 10 }} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
        <Bar dataKey="difficulty" radius={[4, 4, 0, 0]} maxBarSize={36}>
          {data.map((f, i) => (
            <Cell key={`${f.opponent}-${i}`} fill={fdrColor(f.difficulty)} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const radarConfig = {
  primary: { label: "Pemain", color: "#10B981" },
  compare: { label: "Pembanding", color: "#8B5CF6" },
} satisfies ChartConfig;

export function PlayerRadarChart({
  primary,
  primaryName,
  compare,
  compareName,
}: {
  primary: { metric: string; value: number }[];
  primaryName: string;
  compare?: { metric: string; value: number }[];
  compareName?: string;
}) {
  const data = primary.map((m) => {
    const other = compare?.find((c) => c.metric === m.metric)?.value;
    return { metric: m.metric, primary: m.value, ...(other === undefined ? {} : { compare: other }) };
  });
  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        Data radar pemain belum tersedia.
      </div>
    );
  }
  return (
    <>
      <ChartContainer config={radarConfig} className="mx-auto h-64 w-full">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="#1F2937" />
          <PolarAngleAxis dataKey="metric" tick={{ fill: "#94A3B8", fontSize: 10 }} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Radar
            name={primaryName}
            dataKey="primary"
            stroke="#10B981"
            fill="#10B981"
            fillOpacity={0.25}
          />
          {compare && (
            <Radar
              name={compareName ?? "Pembanding"}
              dataKey="compare"
              stroke="#8B5CF6"
              fill="#8B5CF6"
              fillOpacity={0.18}
            />
          )}
        </RadarChart>
      </ChartContainer>
      <div className="flex items-center justify-center gap-4 text-[11px]">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-live" /> {primaryName}
        </span>
        {compare && (
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-ai" /> {compareName}
          </span>
        )}
      </div>
    </>
  );
}

const leadersConfig = { value: { label: "Nilai", color: "#10B981" } } satisfies ChartConfig;

export function LeadersChart({ data, unit }: { data: PlayerStat[]; unit: string }) {
  const rows = data.slice(0, 5).map((p) => ({ name: p.player_name, value: p.value }));
  if (rows.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
        Belum ada data {unit.toLowerCase()}.
      </div>
    );
  }
  return (
    <ChartContainer config={leadersConfig} className="h-44 w-full">
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke="#1F2937" strokeDasharray="3 3" />
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="name"
          width={104}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "#CBD5E1", fontSize: 10 }}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
        <Bar dataKey="value" fill="#10B981" radius={[0, 4, 4, 0]} maxBarSize={14} />
      </BarChart>
    </ChartContainer>
  );
}
