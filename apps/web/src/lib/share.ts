import type { Metadata } from "next";
import { connection } from "next/server";
import type { MatchDetail } from "./types";

export async function social(title: string, description: string, path = "/share.png"): Promise<Metadata> {
  // Compose provides the public origin at runtime, after the Docker build.
  await connection();
  const origin = process.env["NEXT_PUBLIC_APP_URL"] || "http://localhost:3000";
  const url = new URL(path, origin).href;
  return {
    openGraph: {
      title,
      description,
      siteName: "Scoreboard",
      images: [{ url, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [url] },
  };
}

export async function shareDetail(id: string): Promise<MatchDetail | null> {
  if (!id || id === "." || id === "..") return null;
  const path = "/api/v1/matches/" + encodeURIComponent(id);
  try {
    if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") {
      const { mockApi } = await import("./mock-api");
      return await mockApi<MatchDetail>(path);
    }
    const res = await fetch(new URL(path, process.env.INTERNAL_API_URL || "http://localhost:8080"), {
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (res.ok) return await res.json();
  } catch {
    // Public previews should still work during API outages.
  }
  return null;
}
