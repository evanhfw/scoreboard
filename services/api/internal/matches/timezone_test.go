package matches

import (
	"testing"
	"time"
)

func TestMatchLocation(t *testing.T) {
	if loc, err := matchLocation(""); err != nil || loc != wib {
		t.Fatal("legacy requests should default to WIB")
	}
	if _, err := matchLocation("Bad/Zone"); err == nil {
		t.Fatal("invalid zone accepted")
	}
	loc, err := matchLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	day, err := time.ParseInLocation("2006-01-02", "2026-03-08", loc)
	if err != nil || day.AddDate(0, 0, 1).Sub(day) != 23*time.Hour {
		t.Fatal("expected a 23-hour spring transition day")
	}
}
