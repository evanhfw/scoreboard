"use client";

import { useParams } from "next/navigation";
import { MatchDetailView } from "@/components/dashboard/match-detail";

export default function MatchPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <MatchDetailView id={id} />;
}
