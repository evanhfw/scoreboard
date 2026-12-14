"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Eye,
  EyeOff,
  LayoutGrid,
  Menu,
  Settings,
  Star,
  Bell,
  UserRound,
  LogOut,
  Newspaper,
  Search,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { api, isDemoMode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUI } from "@/stores/ui";
import { CommandBar } from "./command-bar";
import { WAAlertsModal } from "./wa-alerts";
import { RightRail } from "./right-rail";
import { useFollowedLeagues, useMe, useServerPins } from "./queries";
import { PersonalNav } from "./personal";
import { usePreferences } from "./preferences";
import { MatchStream } from "./match-stream";
import { Dialog, DialogTitle, DialogContent, DialogDescription } from "@/components/ui/dialog";
import "./dashboard.css";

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
  const { data: serverLeagues } = useFollowedLeagues();
  const hydratePins = useUI((s) => s.hydratePins);
  const initSpoiler = useUI((s) => s.initSpoiler);
  const spoilerFree = useUI((s) => s.spoilerFree);
  const toggleSpoiler = useUI((s) => s.toggleSpoiler);
  const openCommand = useUI((s) => s.openCommand);
  const openWa = useUI((s) => s.openWa);
  const queryClient = useQueryClient();
  const isVip = user?.role === "VIP";
  const [menu, setMenu] = useState(false);
  const { compact, featured, rail, change } = usePreferences();
  const wall = pathname === "/live-wall";
  useEffect(() => {
    setMenu(false);
  }, [pathname]);

  useEffect(() => {
    void useUI.persist.rehydrate();
    void usePreferences.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (serverPins?.length) hydratePins(serverPins);
  }, [serverPins, hydratePins]);

  useEffect(() => {
    if (serverLeagues?.length) change({ leagues: serverLeagues });
  }, [serverLeagues, change]);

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
      toast.success("Signed out");
      queryClient.clear();
      window.location.assign("/signin");
    } catch {
      toast.error("Could not sign out. Try again.");
    }
  };

  const navigation = (
    <nav className="space-y-1" aria-label="Main navigation">
      {NAV.map(({ href, match, icon: Icon, label }) => (
        <Link
          key={href}
          href={href}
          onClick={() => setMenu(false)}
          aria-current={isActive(pathname, match) ? "page" : undefined}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-elevated aria-[current=page]:bg-live/10 aria-[current=page]:text-live"
        >
          <Icon size={18} />
          {label}
        </Link>
      ))}
    </nav>
  );
  const settings = (
    <button
      aria-label="Settings"
      onClick={() => setMenu(true)}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-elevated"
    >
      <Settings size={18} />
      Settings
    </button>
  );
  const following = () => {
    if (pathname !== "/matches") window.location.assign("/matches#following");
    else if (location.hash !== "#following") location.hash = "following";
    else window.dispatchEvent(new Event("rondo-following"));
  };
  return (
    <div className="dashboard min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-2 px-3 sm:gap-5 sm:px-6">
          <Link
            href="/matches"
            className="mr-auto flex items-center gap-2 text-xl font-extrabold tracking-[-.05em] lg:mr-0 lg:w-52"
          >
            <img src="/icons/scoreboard.svg" width="32" height="32" alt="" />
            Scoreboard
            {isDemoMode && (
              <span className="rounded-md bg-amber-400/10 px-2 py-1 text-xs tracking-normal text-amber-300">
                Demo
              </span>
            )}
          </Link>
          <button
            aria-label="Search and ask AI"
            onClick={() => openCommand("search")}
            className="tool sm:mr-auto sm:w-[min(42vw,540px)] sm:bg-card"
          >
            <Search />
            <span className="mr-auto hidden sm:inline">Search teams, players or matches</span>
            <kbd className="hidden text-xs lg:inline">⌘ K</kbd>
          </button>
          <button
            type="button"
            title="Spoiler-free mode (S)"
            aria-label="Spoiler-Free"
            aria-pressed={spoilerFree}
            onClick={toggleSpoiler}
            className="tool"
          >
            {spoilerFree ? <EyeOff /> : <Eye />}
            <span className="hidden md:inline">Spoiler-Free {spoilerFree ? "ON" : "OFF"}</span>
          </button>
          {isVip && (
            <button className="tool" aria-label="WhatsApp alerts" onClick={openWa}>
              <Bell />
            </button>
          )}
          <button
            onClick={() => setMenu(true)}
            aria-label="Account and settings"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-live/15 text-sm font-bold text-live"
          >
            {user?.name?.[0]?.toUpperCase() || <UserRound size={17} />}
          </button>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1600px] pb-20 lg:pb-0">
        {!wall && (
          <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r p-4 lg:flex">
            {navigation}
            <PersonalNav />
            <div className="mt-auto border-t pt-4">{settings}</div>
          </aside>
        )}
        <main className={cn("mx-auto min-w-0 flex-1 px-3 py-5 sm:px-6 lg:py-7", !wall && "max-w-5xl")}>
          <MatchStream />
          {children}
        </main>
        {!wall && rail && (
          <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[304px] shrink-0 space-y-5 overflow-y-auto border-l px-4 py-7 xl:block 2xl:w-[344px]">
            <RightRail canUseAi={Boolean(user)} />
          </aside>
        )}
      </div>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] text-[11px] text-muted-foreground backdrop-blur lg:hidden"
        aria-label="Bottom navigation"
      >
        {NAV.slice(0, 3).map(({ href, match, icon: Icon, label }, i) => (
          <Link
            key={href}
            href={href}
            onClick={() => {
              if (href === "/matches") window.dispatchEvent(new Event("rondo-all"));
            }}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1",
              isActive(pathname, match) && "text-live",
              i === 1 ? "order-3" : i === 2 ? "order-4" : "order-1",
            )}
          >
            <Icon size={19} />
            {label}
          </Link>
        ))}
        <button onClick={following} className="order-2 flex flex-col items-center justify-center gap-1">
          <Star size={19} />
          Following
        </button>
        <button
          onClick={() => setMenu(true)}
          className="order-5 flex flex-col items-center justify-center gap-1"
        >
          <Menu size={19} />
          More
        </button>
      </nav>
      <Dialog open={menu} onOpenChange={setMenu}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogTitle>{user?.name || "Settings"}</DialogTitle>
          <DialogDescription>Customise your dashboard on this device.</DialogDescription>
          {(["compact", "featured", "rail"] as const).map((key, i) => (
            <label
              key={key}
              className={cn("flex items-center justify-between", key === "rail" && "max-xl:hidden")}
            >
              {["Compact fixtures", "Featured match", "Show right sidebar"][i]}
              <input
                type="checkbox"
                className="size-4 accent-emerald-400"
                checked={{ compact, featured, rail }[key]}
                onChange={(e) => change({ [key]: e.target.checked })}
              />
            </label>
          ))}
          <Link
            href={user ? "/onboarding" : "/signin"}
            onClick={() => setMenu(false)}
            className="inline-flex items-center gap-2 text-sm font-medium text-live hover:underline"
          >
            Personalize leagues &amp; teams →
          </Link>
          <a href="/status" className="text-sm text-muted-foreground hover:text-live">
            Service status →
          </a>
          {user ? (
            <button onClick={signOut} className="flex items-center gap-2 text-muted-foreground">
              <LogOut size={16} />
              Sign out
            </button>
          ) : (
            <Link className="text-live" href="/signin">
              Sign in →
            </Link>
          )}
          <div className="space-y-4 lg:hidden">
            {navigation}
            <PersonalNav />
          </div>
        </DialogContent>
      </Dialog>
      <CommandBar />
      {isVip && <WAAlertsModal />}
    </div>
  );
}
