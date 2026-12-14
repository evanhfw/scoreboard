"use client";

import Link from "next/link";
import { useUI } from "@/stores/ui";

export function PlayerLink({ id, name }: { id?: string; name: string }) {
  const style = "hover:text-live hover:underline focus-visible:underline";
  return id ? (
    <Link href={"/players/" + encodeURIComponent(id)} prefetch={false} className={style}>{name}</Link>
  ) : (
    <button type="button" className={style} title={"Search for " + name}
      onClick={() => useUI.getState().openCommand("search", name)}>
      {name}
    </button>
  );
}
