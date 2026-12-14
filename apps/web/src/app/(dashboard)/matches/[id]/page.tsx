import { MatchDetailView } from "@/components/dashboard/match-detail";
import { teamName } from "@/components/dashboard/format";
import { shareDetail, social } from "@/lib/share";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const match = (await shareDetail(id))?.match;
  if (!match) return social("Scoreboard", "Follow live football scores and match stats.");
  const title = teamName(match, "home") + " vs " + teamName(match, "away");
  const description = [match.league?.name, match.stadium, "Match stats and timeline"]
    .filter(Boolean)
    .join(" · ");
  const path =
    "/matches/" +
    encodeURIComponent(id) +
    "/share?v=" +
    encodeURIComponent(
      [match.revision, match.status, match.minute, match.home_score, match.away_score].join("-"),
    );
  return { title, description, ...(await social(title, description, path)) };
}

export default async function MatchPage({ params }: Props) {
  return <MatchDetailView id={(await params).id} />;
}
