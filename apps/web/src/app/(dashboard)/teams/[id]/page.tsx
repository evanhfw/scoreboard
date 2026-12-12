"use client";

import { useParams } from "next/navigation";
import { TeamView } from "@/components/dashboard/team-view";

export default function TeamPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  return <TeamView id={id} />;
}
