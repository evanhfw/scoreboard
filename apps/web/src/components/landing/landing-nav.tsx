"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const links = [
  { href: "#story", label: "Cerita 90'" },
  { href: "#preview", label: "Live Preview" },
  { href: "#features", label: "Fitur Utama" },
  { href: "#analytics", label: "Analytics & AI" },
  { href: "#opensource", label: "Open Source" },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl border border-live/35 bg-live/15 text-live transition group-hover:scale-105">
            <Activity className="size-5" />
          </span>
          <span>
            <span className="block text-base leading-none font-extrabold tracking-tight">PitchPulse</span>
            <span className="mt-0.5 block text-[10px] text-muted-foreground">Football Superapp</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-xs font-medium text-muted-foreground md:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="transition hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Button asChild variant="ghost" className="h-9 px-3.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
            <Link href="/signin">Sign In</Link>
          </Button>
          <Button asChild className="h-9 px-4 text-xs font-bold shadow-lg shadow-live/20">
            <Link href="/signup">Mulai Gratis</Link>
          </Button>
        </div>

        <button
          type="button"
          aria-label={open ? "Tutup menu" : "Buka menu"}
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
              <Link href="/signin">Sign In</Link>
            </Button>
            <Button asChild className="h-10 font-bold">
              <Link href="/signup">Sign Up</Link>
            </Button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
