"use client";

import { useState } from "react";
import photos from "@/lib/pl-photos.json";

const premierLeague: Record<string, string> = photos;

export function PlayerPhoto({ id, name, size = 28 }: { id?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState<string>();
  const code = id && premierLeague[id];
  const src = id && /^\d+$/.test(id)
    ? code
      ? `https://resources.premierleague.com/premierleague25/photos/players/110x140/${code}.png`
      : `https://a.espncdn.com/i/headshots/soccer/players/full/${id}.png`
    : undefined;
  const words = name.trim().split(/\s+/);
  const initials = (words[0].slice(0, 1) + (words.length > 1 ? words.at(-1)?.slice(0, 1) : "")).toUpperCase();

  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-elevated align-middle font-bold text-muted-foreground"
      style={{ width: size, height: size, fontSize: size * 0.35 }}
    >
      {src && failed !== src ? (
        <img
          key={src}
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          width={size}
          height={size}
          className="size-full object-cover object-top"
          onError={() => setFailed(src)}
        />
      ) : initials || "?"}
    </span>
  );
}
