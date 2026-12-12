package matches

import (
	"fmt"
	"strings"
	"time"
)

// ICSMatch is the minimal match projection needed to build a calendar event.
type ICSMatch struct {
	ID        string
	HomeTeam  string
	AwayTeam  string
	League    string
	Broadcast string
	Stadium   string
	Kickoff   time.Time
}

// GenerateICS renders one RFC 5545 VEVENT in Asia/Jakarta (WIB) time.
func GenerateICS(m ICSMatch) string {
	return generateICS(m, time.Now())
}

func generateICS(m ICSMatch, now time.Time) string {
	start := m.Kickoff.In(wib)
	end := start.Add(2 * time.Hour)

	description := strings.TrimSpace(m.League)
	if m.Broadcast != "" {
		description = strings.TrimSpace(description + " • " + m.Broadcast)
	}

	lines := []string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//PitchPulse//Match Calendar//EN",
		"CALSCALE:GREGORIAN",
		"METHOD:PUBLISH",
		"BEGIN:VTIMEZONE",
		"TZID:Asia/Jakarta",
		"BEGIN:STANDARD",
		"DTSTART:19700101T000000",
		"TZOFFSETFROM:+0700",
		"TZOFFSETTO:+0700",
		"TZNAME:WIB",
		"END:STANDARD",
		"END:VTIMEZONE",
		"BEGIN:VEVENT",
		"UID:" + escapeText(m.ID) + "@pitchpulse",
		"DTSTAMP:" + now.UTC().Format("20060102T150405Z"),
		"DTSTART;TZID=Asia/Jakarta:" + start.Format("20060102T150405"),
		"DTEND;TZID=Asia/Jakarta:" + end.Format("20060102T150405"),
		"SUMMARY:" + escapeText(m.HomeTeam+" vs "+m.AwayTeam),
		"DESCRIPTION:" + escapeText(description),
		"LOCATION:" + escapeText(m.Stadium),
		"STATUS:CONFIRMED",
		"END:VEVENT",
		"END:VCALENDAR",
	}

	var b strings.Builder
	for _, line := range lines {
		b.WriteString(foldLine(line))
		b.WriteString("\r\n")
	}
	return b.String()
}

// escapeText applies RFC 5545 TEXT escaping.
func escapeText(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, ";", `\;`)
	s = strings.ReplaceAll(s, ",", `\,`)
	s = strings.ReplaceAll(s, "\r\n", `\n`)
	s = strings.ReplaceAll(s, "\n", `\n`)
	return strings.ReplaceAll(s, "\r", `\n`)
}

// foldLine wraps a content line at 75 octets, continuation lines start with a space.
func foldLine(line string) string {
	const limit = 75
	if len(line) <= limit {
		return line
	}
	var b strings.Builder
	chunk := make([]byte, 0, limit)
	for _, r := range line {
		enc := []byte(string(r))
		if len(chunk)+len(enc) > limit-1 {
			b.Write(chunk)
			b.WriteString("\r\n ")
			chunk = chunk[:0]
		}
		chunk = append(chunk, enc...)
	}
	b.Write(chunk)
	return b.String()
}

// icsFileName keeps the Content-Disposition filename safe.
func icsFileName(id string) string {
	return fmt.Sprintf("%s.ics", strings.Map(func(r rune) rune {
		if r == '/' || r == '\\' || r == '"' {
			return '-'
		}
		return r
	}, id))
}
