"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CalendarDays,
  Eye,
  EyeOff,
  LayoutGrid,
  LogIn,
  LogOut,
  Newspaper,
  Search,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { CommandBar } from "./command-bar";
import { WAAlertsModal } from "./wa-alerts";
import { RightRail } from "./right-rail";
import { useMe, useServerPins } from "./queries";
import { formatDayMonthWIB } from "./format";

const NAV = [
  { href: "/matches", label: "Matches", icon: CalendarDays, match: ["/matches", "/teams", "/players"] },
  { href: "/live-wall", label: "Live Wall", icon: LayoutGrid, match: ["/live-wall"] },
  { href: "/leagues/eng.1", label: "Leagues", icon: Trophy, match: ["/leagues"] },
  { href: "/news", label: "News", icon: Newspaper, match: ["/news"] },
];

function isActive(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: user } = useMe();
  const { data: serverPins } = useServerPins();
  const hydratePins = useUI((s) => s.hydratePins);
  const initSpoiler = useUI((s) => s.initSpoiler);
  const spoilerFree = useUI((s) => s.spoilerFree);
  const toggleSpoiler = useUI((s) => s.toggleSpoiler);
  const openCommand = useUI((s) => s.openCommand);
  const openWa = useUI((s) => s.openWa);
  const queryClient = useQueryClient();
  const isVip = user?.role === "VIP";
  const [todayLabel, setTodayLabel] = useState("Matchday");

  useEffect(() => {
    void useUI.persist.rehydrate();
    setTodayLabel(`${formatDayMonthWIB(new Date().toISOString())} • WIB`);
  }, []);

  useEffect(() => {
    if (serverPins?.length) hydratePins(serverPins);
  }, [serverPins, hydratePins]);

  useEffect(() => {
    if (user) initSpoiler(user.spoiler_free_default);
  }, [user, initSpoiler]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommand("search");
        return;
      }
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        toggleSpoiler();
        toast(spoilerFree ? "Spoiler-Free OFF" : "Spoiler-Free ON");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openCommand, spoilerFree, toggleSpoiler]);

  const signOut = async () => {
    try {
      await api("/api/v1/auth/signout", { method: "POST" });
      toast.success("Berhasil keluar");
      await queryClient.invalidateQueries();
    } catch {
      toast.error("Gagal keluar. Coba lagi.");
    }
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/matches" className="flex items-center gap-2.5 text-left">
            <span className="flex size-8 items-center justify-center rounded-lg border border-live/30 bg-live/15 text-live">
              <Activity className="size-4" />
            </span>
            <span>
              <span className="block text-sm font-bold leading-none tracking-tight">PitchPulse</span>
              <span className="mt-0.5 block text-[10px] tabular-nums text-muted-foreground">
                {todayLabel}
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            {isVip && (
              <button
                type="button"
                onClick={openWa}
                className="rounded-lg border border-live/35 bg-live/15 p-2 text-live transition-colors hover:bg-live/25"
                title="Smart WA Alerts (VIP)"
                aria-label="Smart WA Alerts"
              >
                <Zap className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleSpoiler}
              className={cn(
                "rounded-lg border p-2 transition-colors",
                spoilerFree
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
              title="Spoiler-Free Mode (S)"
              aria-label="Spoiler-Free Mode"
              aria-pressed={spoilerFree}
            >
              {spoilerFree ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
            <button
              type="button"
              onClick={() => openCommand("search")}
              className="flex items-center gap-1.5 rounded-lg border border-ai/35 bg-ai/10 px-2.5 py-1.5 text-xs font-medium text-violet-300"
            >
              <Search className="size-3.5" />
              <span className="hidden sm:inline">Search / AI</span>
              <span className="sm:hidden">Cari</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex min-h-[calc(100dvh-3.5rem)] w-full max-w-[1440px] pb-20 lg:min-h-dvh lg:pb-0">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-border bg-background px-4 py-5 lg:flex">
          <div>
            <Link href="/matches" className="mb-7 flex w-full items-center gap-3 px-2 text-left">
              <span className="flex size-9 items-center justify-center rounded-xl border border-live/30 bg-live/15 text-live">
                <Activity className="size-5" />
              </span>
              <span>
                <span className="block text-base font-bold leading-tight tracking-tight">PitchPulse</span>
                <span className="block text-[11px] tabular-nums text-muted-foreground">Superapp • WIB</span>
              </span>
            </Link>

            <nav className="space-y-1" aria-label="Navigasi utama">
              {NAV.map((item) => {
                const active = isActive(pathname, item.match);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                      active
                        ? "border border-border bg-elevated text-foreground"
                        : "text-muted-foreground hover:bg-card hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("size-4", active && "text-live")} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-7 border-t border-border pt-6">
              <Link
                href="/matches"
                className="mb-2.5 flex items-center gap-2 rounded-xl px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                <Sparkles className="size-3.5 text-ai" /> AI Daily Brief
              </Link>
              <button
                type="button"
                onClick={() => openCommand("ai", "Jadwal Big Match malam ini WIB?")}
                className="w-full rounded-xl border border-ai/25 bg-ai/10 px-3 py-2 text-left text-[11px] leading-relaxed text-violet-200 transition-colors hover:bg-ai/20"
              >
                “Jadwal Big Match malam ini WIB?”
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {isVip && (
              <button
                type="button"
                onClick={openWa}
                className="flex w-full items-center justify-between rounded-xl border border-live/30 bg-live/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-live/20"
              >
                <span className="flex items-center gap-2">
                  <Zap className="size-3.5 text-live" /> WA Smart Alerts
                </span>
                <span className="rounded bg-live/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  VIP
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleSpoiler}
              className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-elevated"
            >
              <span className="flex items-center gap-2">
                {spoilerFree ? <EyeOff className="size-3.5 text-amber-400" /> : <Eye className="size-3.5" />}
                Spoiler-Free
              </span>
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                  spoilerFree ? "bg-amber-500/20 text-amber-300" : "bg-elevated text-muted-foreground",
                )}
              >
                {spoilerFree ? "ON" : "OFF"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openCommand("search")}
              className="flex w-full items-center justify-between rounded-xl border border-ai/35 bg-ai/10 px-3 py-2.5 text-xs font-medium text-violet-200 transition-colors hover:bg-ai/20"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="size-4 text-ai" /> Search & AI
              </span>
              <kbd className="rounded border border-ai/30 bg-background/70 px-1.5 py-0.5 text-[10px] text-violet-300">
                ⌘K
              </kbd>
            </button>

            <div className="flex items-center justify-between gap-2 px-1 pt-1 text-[11px] text-muted-foreground">
              {user ? (
                <>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">{user.name}</span>
                    <span className="block text-[10px] uppercase tracking-wide text-emerald-400">
                      {user.role}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={signOut}
                    className="rounded-lg p-1.5 hover:bg-elevated hover:text-foreground"
                    title="Keluar"
                    aria-label="Keluar"
                  >
                    <LogOut className="size-3.5" />
                  </button>
                </>
              ) : (
                <Link
                  href="/signin"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-[11px] font-medium hover:bg-elevated"
                >
                  <LogIn className="size-3.5" /> Masuk
                </Link>
              )}
            </div>
          </div>
        </aside>

        <main className="mx-auto w-full min-w-0 max-w-4xl flex-1 px-3 py-4 sm:px-5 lg:px-7 lg:py-6">
          {children}
        </main>

        <aside className="sticky top-0 hidden h-screen w-80 shrink-0 space-y-5 overflow-y-auto border-l border-border bg-background px-5 py-6 [scrollbar-width:none] xl:w-96 lg:block [&::-webkit-scrollbar]:hidden">
          <RightRail canUseAi={Boolean(user)} />
        </aside>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-4 items-center border-t border-border bg-background/95 px-2 backdrop-blur-md lg:hidden"
        aria-label="Navigasi bawah"
      >
        {NAV.map((item) => {
          const active = isActive(pathname, item.match);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium transition-colors",
                active ? "text-live" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <CommandBar />
      {isVip && <WAAlertsModal />}
    </div>
  );
}
