"use client";

import { useParams } from "next/navigation";
import { PlayerView } from "@/components/dashboard/player-view";

export default function PlayerPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <PlayerView id={id} />;
}
