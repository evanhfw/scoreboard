import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { teamLogo, teamName } from "@/components/dashboard/format";
import { shareDetail } from "@/lib/share";
import { timeline } from "./timeline";

async function crest(src?: string) {
  if (!src || !/^https:\/\/a\.espncdn\.com\/i\/teamlogos\/soccer\/[\w./-]+\.png$/i.test(src)) return;
  try {
    const res = await fetch(src, {
      redirect: "error",
      signal: AbortSignal.timeout(2000),
      next: { revalidate: 86400 },
    });
    if (res.ok && res.headers.get("content-type")?.startsWith("image/png"))
      return "data:image/png;base64," + Buffer.from(await res.arrayBuffer()).toString("base64");
  } catch {
    // The team name and initials also work without a crest.
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const detail = await shareDetail((await params).id);
  if (!detail?.match)
    return new Response(await readFile("public/share.png"), {
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
    });
  const m = detail.match;
  const live = m.status === "LIVE";
  const { half, bars, markers } = timeline(detail);
  const showChart = live && (bars.length > 0 || markers.length > 0);
  const date = new Date(m.kickoff_at);
  const tz = { timeZone: "Asia/Jakarta" };
  const kickoff = date.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" });
  const day = date.toLocaleDateString("en-GB", { ...tz, day: "numeric", month: "short", year: "numeric" });
  const label = live
    ? half
      ? "HALF TIME"
      : "LIVE " + (m.minute || "")
    : m.status === "FINISHED"
      ? "FULL TIME"
      : m.status === "UPCOMING"
        ? "KICK-OFF · WIB"
        : "POSTPONED";
  const score =
    m.status === "UPCOMING" ? kickoff : m.status === "POSTPONED" ? "VS" : m.home_score + " – " + m.away_score;
  const [home, away] = await Promise.all([crest(teamLogo(m, "home")), crest(teamLogo(m, "away"))]);
  function team(side: "home" | "away", logo?: string) {
    const name = teamName(m, side);
    return (
      <div
        style={{
          display: "flex",
          width: 370,
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          fontSize: name.length > 14 ? 34 : name.length > 10 ? 42 : 54,
        }}
      >
        {logo ? (
          <img width={188} height={188} src={logo} alt="" />
        ) : (
          <div
            style={{
              display: "flex",
              width: 188,
              height: 188,
              borderRadius: 94,
              background: "#ffffff18",
              justifyContent: "center",
              alignItems: "center",
              fontSize: 64,
            }}
          >
            {(m[side === "home" ? "home_team" : "away_team"]?.short_name || name).slice(0, 3).toUpperCase()}
          </div>
        )}
        <div style={{ marginTop: 16 }}>{name}</div>
      </div>
    );
  }
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        backgroundColor: "#090f19",
        color: "white",
        fontWeight: 700,
        backgroundImage:
          "radial-gradient(ellipse 600px 550px at 120px 300px, #541e2a, transparent), radial-gradient(ellipse 600px 550px at 1080px 300px, #123668, transparent)",
      }}
    >
      <svg width="1200" height="630" style={{ position: "absolute" }}>
        <circle cx="600" cy="315" r="220" fill="none" stroke="#ffffff19" strokeWidth="2" />
        <path d="M600 0V630" stroke="#ffffff14" strokeWidth="2" />
      </svg>
      <div
        style={{
          display: "flex",
          position: "absolute",
          top: 42,
          left: 54,
          width: 1092,
          alignItems: "center",
          fontSize: 38,
        }}
      >
        <svg width="58" height="58" viewBox="0 0 64 64">
          <rect x="5" y="13" width="54" height="38" rx="8" fill="#0b0f17" stroke="#49efae" strokeWidth="4" />
          <path d="M16 25h8v14h-8zM40 25h8v14h-8z" fill="none" stroke="#49efae" strokeWidth="4" />
          <path d="M32 28v1m0 6v1" stroke="white" strokeWidth="3" />
        </svg>
        <div style={{ marginLeft: 12 }}>Scoreboard</div>
        <div style={{ marginLeft: "auto", fontSize: 30 }}>{m.league?.name || m.league_id}</div>
      </div>
      <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "center" }}>
        {team("home", home)}
        <div style={{ display: "flex", flexDirection: "column", width: 420, alignItems: "center" }}>
          <div
            style={{
              background: "#103730",
              color: "#49efae",
              padding: "9px 22px",
              borderRadius: 40,
              fontSize: 25,
              letterSpacing: 2,
            }}
          >
            {label}
          </div>
          <div
            style={{ fontSize: score.length > 5 || m.status === "UPCOMING" ? 116 : 158, letterSpacing: -5 }}
          >
            {score}
          </div>
        </div>
        {team("away", away)}
      </div>
      {showChart ? (
        <svg
          width="1100"
          height="140"
          viewBox="-50 -70 1100 140"
          style={{ position: "absolute", left: 50, bottom: 10 }}
        >
          <path d="M0 0H1000" stroke="#ffffff44" strokeWidth="2" />
          {bars.map(({ x, height, width }, i) => (
            <rect
              key={i}
              x={x - width / 2}
              y={Math.min(0, -height)}
              width={width}
              height={Math.abs(height)}
              rx="4"
              fill={height > 0 ? "#fa6577" : "#59afff"}
            />
          ))}
          {markers.map(({ x, y, red }, i) => {
            return red ? (
              <rect key={i} x={x - 9} y={y - 13} width="18" height="26" rx="3" fill="#ff394e" />
            ) : (
              <g key={i} transform={`translate(${x} ${y})`}>
                <circle r="14" cx="0" cy="0" fill="white" stroke="#101725" strokeWidth="2" />
                <path
                  d="M0 -7L7 -2L4 6H-4L-7 -2Z M0 -7V-13 M7 -2L12 -4 M4 6L8 11 M-4 6L-8 11 M-7 -2L-12 -4"
                  fill="#101725"
                  stroke="#101725"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>
      ) : (
        <div
          style={{
            position: "absolute",
            display: "flex",
            bottom: 42,
            width: "100%",
            justifyContent: "center",
            color: "#c1cbd9",
            fontSize: 28,
          }}
        >
          {[m.stadium, m.status !== "POSTPONED" && day].filter(Boolean).join("   ·   ")}
        </div>
      )}
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [{ name: "Inter", data: await readFile("public/inter-share.ttf"), weight: 700 }],
      headers: { "Cache-Control": "public, max-age=30, s-maxage=30" },
    },
  );
}
