"use client";

import { useEffect, useState } from "react";

const demoKickoff = "2026-12-13T19:45:00Z";

export function LocalKickoff() {
  const [label, setLabel] = useState("13 Dec, 19:45 UTC");
  useEffect(() => {
    const update = () => setLabel(new Intl.DateTimeFormat("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
    }).format(new Date(demoKickoff)));
    update();
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);
  return <time dateTime={demoKickoff}>{label}</time>;
}
