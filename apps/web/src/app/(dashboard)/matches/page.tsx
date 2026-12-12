import type { Metadata } from "next";
import { MatchesFeed } from "@/components/dashboard/matches-feed";

export const metadata: Metadata = { title: "Matchday Hub" };
export const dynamic = "force-dynamic";

export default function MatchesPage() {
  return <MatchesFeed />;
}
