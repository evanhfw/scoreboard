"use client";
import { PlayerLink } from "./player-link";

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
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { FDRFixture, PlayerStat } from "@/lib/types";
import { fdrColor } from "./format";

const progressionConfig = {
  points: { label: "Points", color: "#10B981" },
} satisfies ChartConfig;

export function ProgressionChart({ data }: { data: { matchday: number; points: number }[] }) {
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
          tickFormatter={(v: number) => `M${v}`}
        />
        <YAxis allowDecimals={false} width={28} tickLine={false} axisLine={false} tick={{ fill: "#94A3B8", fontSize: 10 }} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent labelFormatter={(_, payload) => `Match ${payload[0]?.payload.matchday}`} />}
        />
        <Area
          type="linear"
          dot={{ r: 2, fill: "#10B981" }}
          dataKey="points"
          stroke="#10B981"
          strokeWidth={2}
          fill="url(#progression-fill)"
        />
      </AreaChart>
    </ChartContainer>
  );
}

const fdrConfig = { difficulty: { label: "Difficulty", color: "#10B981" } } satisfies ChartConfig;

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
  primary: { label: "Player", color: "#10B981" },
  compare: { label: "Comparison", color: "#8B5CF6" },
} satisfies ChartConfig;

export function PlayerRadarChart({
  primary,
  primaryId, compareId,
  primaryName,
  compare,
  compareName,
}: {
  primary: { metric: string; value: number }[];
  primaryId: string; compareId?: string;
  primaryName: string;
  compare?: { metric: string; value: number }[];
  compareName?: string;
}) {
  const data = primary.filter((m) => !compare || compare.some((c) => c.metric === m.metric)).map((m) => {
    const other = compare?.find((c) => c.metric === m.metric)?.value;
    return { metric: m.metric, primary: m.value, ...(other === undefined ? {} : { compare: other }) };
  });
  if (data.length < 3) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        Player radar data is unavailable.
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
          <Radar name={primaryName} dataKey="primary" stroke="#10B981" fill="#10B981" fillOpacity={0.25} />
          {compare && (
            <Radar
              name={compareName ?? "Comparison"}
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
          <span className="size-2 rounded-full bg-live" /> <PlayerLink id={primaryId} name={primaryName} />
        </span>
        {compare && (
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-ai" /> <PlayerLink id={compareId} name={compareName ?? "Comparison"} />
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
        No data for {unit.toLowerCase()}.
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
          tick={({ x, y, index }) => (
            <a href={"/players/" + encodeURIComponent(data[index].player_id)}>
              <text x={x} y={y} dy={4} textAnchor="end" fontSize={10} className="fill-foreground hover:fill-live">
                {data[index].player_name}
              </text>
            </a>
          )}
        />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
        <Bar dataKey="value" fill="#10B981" radius={[0, 4, 4, 0]} maxBarSize={14} />
      </BarChart>
    </ChartContainer>
  );
}
