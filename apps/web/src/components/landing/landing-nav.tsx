"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const links = [
  { href: "#story", label: "Match demo" },
  { href: "#features", label: "Features" },
  { href: "#preview", label: "Ask AI" },
  { href: "#faq", label: "FAQ" },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex items-center gap-2.5">
          <img src="/icons/scoreboard.svg" alt="" width="34" height="34" />
          <span className="text-xl font-extrabold tracking-[-.055em]">Scoreboard</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="transition hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Button asChild variant="ghost" className="h-9 px-3.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
            <Link href="/signin">Sign in</Link>
          </Button>
          <Button asChild className="h-9 px-4 text-sm font-bold rounded-xl bg-live text-primary-foreground hover:bg-emerald-300">
            <Link href="/signup">Sign up free</Link>
          </Button>
        </div>

        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="rounded-xl border border-line bg-surface p-2 text-muted-foreground md:hidden"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-line bg-background/95 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="py-1.5 transition hover:text-live"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
            <Button asChild variant="outline" className="h-10">
              <Link href="/signin">Sign in</Link>
            </Button>
            <Button asChild className="h-10 font-bold">
              <Link href="/signup">Sign up free</Link>
            </Button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
