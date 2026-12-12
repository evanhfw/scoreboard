import type { Metadata } from "next";
import { LiveWall } from "@/components/dashboard/live-wall";

export const metadata: Metadata = { title: "Live Wall" };

export default function LiveWallPage() {
  return <LiveWall />;
}
