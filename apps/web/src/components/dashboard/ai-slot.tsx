"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, LogIn, RefreshCw, Sparkles } from "lucide-react";
import { ApiError, isUnauthorized } from "@/lib/api";
import type { MatchStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useAISummary } from "./queries";

const COPY: Record<"preview" | "catchup" | "recap", { title: string; subtitle: string; action: string }> = {
  preview: {
    title: "AI Match Preview",
    subtitle: "Formations, recent form and key players",
    action: "View preview",
  },
  catchup: {
    title: "Just tuned in?",
    subtitle: "Get a quick match summary",
    action: "Catch Me Up",
  },
  recap: {
    title: "AI Post-Match Recap",
    subtitle: "A short analysis of the result",
    action: "View recap",
  },
};

export function AiSlot({
  matchId,
  status,
  compact = false,
}: {
  matchId: string;
  status: MatchStatus;
  compact?: boolean;
}) {
  const kind = status === "FINISHED" ? "recap" : status === "LIVE" ? "catchup" : "preview";
  const copy = COPY[kind];
  const [open, setOpen] = useState(false);
  const query = useAISummary(matchId, kind, open);
  const notReady = query.error instanceof ApiError && query.error.status === 409;
  const unauthorized = isUnauthorized(query.error);

  return (
    <div
      className={
        compact ? "contents" : "rounded-2xl border border-ai/35 bg-gradient-to-br from-ai/10 to-ai-2/5 p-4"
      }
    >
      <div className="flex items-center justify-between gap-2">
        {!compact && (
          <div className="flex min-w-0 items-center gap-2.5">
            <Sparkles className="size-4 shrink-0 text-ai" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-violet-200">{copy.title}</div>
              <div className="mt-0.5 text-[11px] text-violet-300/80">{copy.subtitle}</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex items-center gap-2 shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-white transition-colors",
            open ? "bg-elevated hover:bg-muted" : "bg-violet-400/15 text-violet-200 hover:bg-violet-400/25",
          )}
        >
          {compact && <Sparkles size={15} />}
          {open ? "Close" : copy.action}
        </button>
      </div>

      {open && (
        <div className="mt-3 w-full border-t border-ai/20 pt-3">
          {query.isPending ? (
            <div className="space-y-2">
              <Skeleton className="h-3 w-full bg-ai/10" />
              <Skeleton className="h-3 w-11/12 bg-ai/10" />
              <Skeleton className="h-3 w-4/5 bg-ai/10" />
            </div>
          ) : query.isError ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-violet-200/90">
              <span>
                {unauthorized
                  ? "Sign in to view AI match summaries."
                  : notReady
                    ? "Check back after full-time for a recap."
                    : query.error instanceof Error
                      ? query.error.message
                      : "AI is unavailable right now."}
              </span>
              {unauthorized ? (
                <Link
                  href="/signin"
                  className="inline-flex items-center gap-1 font-semibold text-violet-300 hover:underline"
                >
                  <LogIn className="size-3" /> Sign in
                </Link>
              ) : !notReady ? (
                <button
                  type="button"
                  onClick={() => void query.refetch()}
                  className="inline-flex items-center gap-1 font-semibold text-violet-300 hover:underline"
                >
                  <RefreshCw className="size-3" /> Try again
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-foreground/95">
                {query.data.content}
              </div>
              <div className="mt-2 text-[10px] text-violet-300/70">
                {query.data.model} • {new Date(query.data.generated_at).toLocaleString("en-GB")}
              </div>
            </>
          )}
          {query.isFetching && !query.isPending && (
            <span className="mt-2 inline-flex items-center gap-1 text-[10px] text-violet-300/70">
              <Loader2 className="size-3 animate-spin" /> Updating…
            </span>
          )}
        </div>
      )}
    </div>
  );
}
