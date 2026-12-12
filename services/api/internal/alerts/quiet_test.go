package alerts

import (
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestInQuietHoursWIBBoundaries(t *testing.T) {
	start, err := parseClock("01:00")
	if err != nil {
		t.Fatal(err)
	}
	end, err := parseClock("05:00")
	if err != nil {
		t.Fatal(err)
	}

	cases := []struct {
		name string
		at   time.Time
		want bool
	}{
		{"before start", time.Date(2026, 12, 12, 0, 59, 59, 0, WIB), false},
		{"at start", time.Date(2026, 12, 12, 1, 0, 0, 0, WIB), true},
		{"inside", time.Date(2026, 12, 12, 3, 30, 0, 0, WIB), true},
		{"last second", time.Date(2026, 12, 12, 4, 59, 59, 0, WIB), true},
		{"at end", time.Date(2026, 12, 12, 5, 0, 0, 0, WIB), false},
		{"after end", time.Date(2026, 12, 12, 12, 0, 0, 0, WIB), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := inQuietHours(tc.at, start, end); got != tc.want {
				t.Fatalf("inQuietHours(%s) = %v, want %v", tc.at, got, tc.want)
			}
		})
	}
}

func TestInQuietHoursUsesWIBFromUTC(t *testing.T) {
	start, _ := parseClock("01:00")
	end, _ := parseClock("05:00")

	// 18:30 UTC == 01:30 WIB.
	utc := time.Date(2026, 12, 11, 18, 30, 0, 0, time.UTC)
	if !inQuietHours(utc, start, end) {
		t.Fatal("01:30 WIB should be inside quiet hours")
	}
}

func TestInQuietHoursWrapAndDisabled(t *testing.T) {
	wrapStart, _ := parseClock("22:00")
	wrapEnd, _ := parseClock("02:00")
	if !inQuietHours(time.Date(2026, 12, 12, 23, 0, 0, 0, WIB), wrapStart, wrapEnd) {
		t.Fatal("23:00 should be inside 22:00-02:00")
	}
	if !inQuietHours(time.Date(2026, 12, 12, 1, 0, 0, 0, WIB), wrapStart, wrapEnd) {
		t.Fatal("01:00 should be inside 22:00-02:00")
	}
	if inQuietHours(time.Date(2026, 12, 12, 12, 0, 0, 0, WIB), wrapStart, wrapEnd) {
		t.Fatal("12:00 should be outside 22:00-02:00")
	}

	same, _ := parseClock("03:00")
	if inQuietHours(time.Date(2026, 12, 12, 3, 0, 0, 0, WIB), same, same) {
		t.Fatal("equal start and end must disable quiet hours")
	}

	if inQuietHours(time.Date(2026, 12, 12, 3, 0, 0, 0, WIB), pgtype.Time{}, pgtype.Time{}) {
		t.Fatal("invalid quiet hours must be treated as disabled")
	}
}

func TestParseClock(t *testing.T) {
	got, err := parseClock("01:00")
	if err != nil {
		t.Fatal(err)
	}
	if got.Microseconds != int64(time.Hour/time.Microsecond) || !got.Valid {
		t.Fatalf("parsed = %+v", got)
	}
	if formatClock(got) != "01:00" {
		t.Fatalf("formatted = %q", formatClock(got))
	}
	for _, raw := range []string{"", "1", "24:00", "01:60", "aa:bb", "01:00:00:00"} {
		if _, err := parseClock(raw); err == nil {
			t.Fatalf("parseClock(%q) expected error", raw)
		}
	}
}
