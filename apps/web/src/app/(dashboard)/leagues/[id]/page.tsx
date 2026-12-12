"use client";

import { useParams } from "next/navigation";
import { LeagueView } from "@/components/dashboard/league-view";

export default function LeaguePage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "eng.1";
  return <LeagueView id={id} />;
}
