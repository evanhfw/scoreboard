"use client";

import { useState } from "react";
import photos from "@/lib/pl-photos.json";

const premierLeague: Record<string, string> = {
  ...photos,
  "p-raya": "154561", "p-white": "198869", "p-saliba": "462424",
  "p-gabriel": "226597", "p-timber": "445122", "p-odegaard": "184029",
  "p-rice": "204480", "p-merino": "195384", "p-saka": "223340",
  "p-havertz": "219847", "p-martinelli": "444145", "p-alisson": "116535",
  "p-vvd": "97032", "p-gravenberch": "441266", "p-macallister": "243016",
  "p-szoboszlai": "424876", "p-salah": "118748", "p-robertson": "122798",
  "p-trent": "169187", "p-konate": "204716", "p-diaz": "244731", "p-jota": "194634",
};

export function PlayerPhoto({ id, name, size = 28 }: { id?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState<string>();
  const code = id && Object.hasOwn(premierLeague, id) ? premierLeague[id] : undefined;
  const src = id && (code || /^\d+$/.test(id))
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
