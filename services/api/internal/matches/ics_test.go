package matches

import (
	"strings"
	"testing"
	"time"
)

func TestGenerateICSValidRFC5545(t *testing.T) {
	kickoff := time.Date(2026, 1, 1, 12, 30, 0, 0, time.UTC)
	now := time.Date(2026, 1, 1, 1, 2, 3, 0, time.UTC)
	body := generateICS(ICSMatch{
		ID:        "m1",
		HomeTeam:  "Persija, Jakarta",
		AwayTeam:  "Persib; Bandung",
		League:    "Liga 1",
		Broadcast: "Indosiar",
		Stadium:   "Gelora Bung Karno",
		Kickoff:   kickoff,
	}, now)

	if !strings.HasSuffix(body, "END:VCALENDAR\r\n") {
		t.Fatalf("body does not end with VCALENDAR CRLF:\n%s", body)
	}
	if len(body) > 0 {
		for i, r := range body {
			if r == '\n' && (i == 0 || body[i-1] != '\r') {
				t.Fatalf("bare LF at byte %d", i)
			}
		}
	}
	checks := []string{
		"BEGIN:VCALENDAR\r\n",
		"BEGIN:VTIMEZONE\r\n",
		"TZID:Asia/Jakarta\r\n",
		"TZOFFSETTO:+0700\r\n",
		"DTSTART;TZID=Asia/Jakarta:20260101T193000\r\n",
		"DTEND;TZID=Asia/Jakarta:20260101T213000\r\n",
		"DTSTAMP:20260101T010203Z\r\n",
		"UID:m1@pitchpulse\r\n",
		`SUMMARY:Persija\, Jakarta vs Persib\; Bandung`,
		`DESCRIPTION:Liga 1 • Indosiar`,
		"STATUS:CONFIRMED\r\n",
	}
	for _, want := range checks {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %q in body:\n%s", want, body)
		}
	}
	assertFolded(t, body)
}

func TestGenerateICSFoldsLongLines(t *testing.T) {
	body := generateICS(ICSMatch{
		ID:       "m2",
		HomeTeam: strings.Repeat("Very Long Team Name ", 6),
		AwayTeam: "Short",
		League:   strings.Repeat("Long League Name ", 8),
		Kickoff:  time.Now(),
	}, time.Now())
	assertFolded(t, body)
}

func assertFolded(t *testing.T, body string) {
	t.Helper()
	for _, line := range strings.Split(body, "\r\n") {
		if len(line) > 75 {
			t.Fatalf("line exceeds 75 octets (%d): %q", len(line), line)
		}
	}
}

func TestICSFileName(t *testing.T) {
	if got := icsFileName(`a/b\c"d`); got != "a-b-c-d.ics" {
		t.Fatalf("icsFileName = %q", got)
	}
}
