// Package alerts evaluates VIP WhatsApp alert rules and delivers via WAHA.
package alerts

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

// WIB is Asia/Jakarta (UTC+7, no DST), used for quiet hours.
var WIB = time.FixedZone("WIB", 7*60*60)

func parseClock(raw string) (pgtype.Time, error) {
	parts := strings.Split(strings.TrimSpace(raw), ":")
	if len(parts) < 2 || len(parts) > 3 {
		return pgtype.Time{}, fmt.Errorf("clock must be HH:MM")
	}
	h, err := strconv.Atoi(parts[0])
	if err != nil || h < 0 || h > 23 {
		return pgtype.Time{}, fmt.Errorf("invalid hour %q", parts[0])
	}
	m, err := strconv.Atoi(parts[1])
	if err != nil || m < 0 || m > 59 {
		return pgtype.Time{}, fmt.Errorf("invalid minute %q", parts[1])
	}
	s := 0
	if len(parts) == 3 {
		s, err = strconv.Atoi(parts[2])
		if err != nil || s < 0 || s > 59 {
			return pgtype.Time{}, fmt.Errorf("invalid second %q", parts[2])
		}
	}
	return pgtype.Time{Microseconds: int64(h*3600+m*60+s) * 1e6, Valid: true}, nil
}

func formatClock(t pgtype.Time) string {
	if !t.Valid {
		return ""
	}
	secs := t.Microseconds / 1e6
	return fmt.Sprintf("%02d:%02d", secs/3600, (secs%3600)/60)
}

// inQuietHours reports whether now (WIB) falls in [start, end). A start after
// end wraps over midnight.
func inQuietHours(now time.Time, start, end pgtype.Time) bool {
	if !start.Valid || !end.Valid {
		return false
	}
	local := now.In(WIB)
	cur := local.Hour()*3600 + local.Minute()*60 + local.Second()
	s := int(start.Microseconds / 1e6)
	e := int(end.Microseconds / 1e6)
	if s == e {
		return false
	}
	if s < e {
		return cur >= s && cur < e
	}
	return cur >= s || cur < e
}
