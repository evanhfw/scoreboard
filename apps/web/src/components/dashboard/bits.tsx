"use client";

import Link from "next/link";
import { AlertTriangle, LogIn, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isUnauthorized } from "@/lib/api";
import type { Match, TeamRef } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formLetters } from "./format";

export function TeamLogo({
  team,
  size = 22,
  className,
}: {
  team?: Pick<TeamRef, "name" | "short_name" | "logo_url">;
  size?: number;
  className?: string;
}) {
  if (team?.logo_url) {
    return (
      // Logos are remote league assets with varying hosts; a plain img avoids next/image domain config.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={team.logo_url}
        alt={team.name ?? team.short_name ?? "Team"}
        width={size}
        height={size}
        loading="lazy"
        className={cn("shrink-0 rounded-full object-contain", className)}
        style={{ width: size, height: size }}
      />
    );
  }
  const initials = (team?.short_name ?? team?.name ?? "?").slice(0, 3).toUpperCase();
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-elevated font-bold text-muted-foreground",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(8, size * 0.34) }}
    >
      {initials}
    </span>
  );
}

export function MatchTeamLogo({
  match,
  side,
  size = 22,
}: {
  match: Match;
  side: "home" | "away";
  size?: number;
}) {
  return <TeamLogo team={side === "home" ? match.home_team : match.away_team} size={size} />;
}

export function FormBadges({ form, className }: { form?: string; className?: string }) {
  const letters = formLetters(form);
  if (letters.length === 0) return <span className="text-[10px] text-muted-foreground">Belum ada form</span>;
  return (
    <span className={cn("inline-flex gap-1", className)}>
      {letters.map((l, i) => (
        <span
          key={`${l}-${i}`}
          className={cn(
            "inline-flex size-5 items-center justify-center rounded text-[10px] font-bold",
            l === "W" && "bg-live/20 text-live",
            l === "D" && "bg-elevated text-muted-foreground",
            l === "L" && "bg-rose-500/20 text-rose-400",
          )}
        >
          {l}
        </span>
      ))}
    </span>
  );
}

export function QueryError({
  error,
  onRetry,
  label = "Gagal memuat data",
}: {
  error: unknown;
  onRetry?: () => void;
  label?: string;
}) {
  const unauthorized = isUnauthorized(error);
  return (
    <div className="rounded-2xl border border-border bg-card p-6 text-center">
      <AlertTriangle className="mx-auto mb-2 size-6 text-amber-400" />
      <div className="text-sm font-semibold">
        {unauthorized ? "Sesi kamu sudah berakhir" : label}
      </div>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
        {unauthorized
          ? "Masuk kembali untuk melanjutkan. Data publik tetap bisa dilihat."
          : error instanceof Error
            ? error.message
            : "API tidak dapat dihubungi. Coba lagi sebentar lagi."}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        {unauthorized && (
          <Button asChild size="sm">
            <Link href="/signin">
              <LogIn /> Masuk
            </Link>
          </Button>
        )}
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw /> Coba Lagi
          </Button>
        )}
      </div>
    </div>
  );
}

export function LoadingBlock({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-16 rounded-2xl bg-elevated" />
      ))}
    </div>
  );
}

export function EmptyBox({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/60 p-7 text-center">
      {icon && <div className="mb-2 flex justify-center text-muted-foreground">{icon}</div>}
      <div className="text-sm font-semibold">{title}</div>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block size-1.5 animate-pulse rounded-full bg-live", className)}
      aria-hidden
    />
  );
}
