import type { Metadata } from "next";
import { NewsView } from "@/components/dashboard/news-view";

export const metadata: Metadata = { title: "News" };

export default function NewsPage() {
  return <NewsView />;
}
