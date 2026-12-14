"use client";

import { CalendarPlus, Download } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Match } from "@/lib/types";
import { teamName } from "./format";

function utcStamp(time: number) {
  return new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function CalendarLinks({ match }: { match: Match }) {
  const path = "/matches/" + encodeURIComponent(match.id);
  const start = Date.parse(match.kickoff_at);
  const upcoming = match.status === "UPCOMING" && Number.isFinite(start);
  const params = upcoming && new URLSearchParams({
    action: "TEMPLATE",
    text: teamName(match, "home") + " vs " + teamName(match, "away"),
    dates: utcStamp(start) + "/" + utcStamp(start + 2 * 60 * 60 * 1000),
    location: match.stadium || "",
    details: [match.league?.name, match.broadcast_label, window.location.origin + path]
      .filter(Boolean).join("\n"),
  });
  return (
    <>
      {params && (
        <a className="flex items-center gap-2 hover:text-live"
          href={"https://calendar.google.com/calendar/render?" + params}
          target="_blank" rel="noopener noreferrer">
          <CalendarPlus size={15} /> Google Calendar
        </a>
      )}
      <a className="flex items-center gap-2 hover:text-live" href={"/api/v1" + path + "/ics"}>
        <Download size={15} /> Download .ics
      </a>
    </>
  );
}

export function MatchCalendar({ match, compact }: { match: Match; compact?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger className="tool" aria-label="Add to calendar">
        <CalendarPlus />
        {!compact && "Add to calendar"}
      </PopoverTrigger>
      <PopoverContent className="w-52 gap-3 p-4 text-sm" align="end">
        <CalendarLinks match={match} />
      </PopoverContent>
    </Popover>
  );
}
