"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

export function AuthTabs() {
  const pathname = usePathname();

  return (
    <div className="grid grid-cols-2 rounded-2xl border border-line bg-surface p-1" role="tablist" aria-label="Mode autentikasi">
      {[
        { href: "/signin", label: "Sign In" },
        { href: "/signup", label: "Sign Up" },
      ].map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            role="tab"
            aria-selected={active}
            className={cn(
              "rounded-xl py-2.5 text-center text-xs font-bold transition",
              active ? "bg-live text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
