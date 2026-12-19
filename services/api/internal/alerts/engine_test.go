package alerts

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/alertsdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

func TestDedupKey(t *testing.T) {
	id := uuid.MustParse("11111111-1111-1111-1111-111111111111")
	if got := DedupKey(id, "m1", "goal-42"); got != "wa:sent:11111111-1111-1111-1111-111111111111:m1:goal-42" {
		t.Fatalf("key = %q", got)
	}
}

func TestConditionHelpers(t *testing.T) {
	if !isGoalOrRed("goal") || !isGoalOrRed("RED") {
		t.Fatal("goal and red must match")
	}
	if isGoalOrRed("yellow") || isGoalOrRed("") {
		t.Fatal("non goal/red must not match")
	}

	if isLateDraw("LIVE", 1, 1, "74'") {
		t.Fatal("74' must not trigger")
	}
	if !isLateDraw("LIVE", 1, 1, "75'") {
		t.Fatal("75' draw must trigger")
	}
	if !isLateDraw("LIVE", 2, 2, "90+3'") {
		t.Fatal("90+3' draw must trigger")
	}
	if isLateDraw("LIVE", 2, 1, "80'") {
		t.Fatal("non-draw must not trigger")
	}
	if isLateDraw("FINISHED", 1, 1, "90'") {
		t.Fatal("finished match must not trigger")
	}
	for minute, want := range map[string]int{"75'": 75, "90+2'": 92, "HT": 0, "": 0, " 67 ": 67} {
		if got := minuteValue(minute); got != want {
			t.Fatalf("minuteValue(%q) = %d, want %d", minute, got, want)
		}
	}
}

func TestTargetMatches(t *testing.T) {
	rule := func(targetType, targetID string) alertsdb.WaAlertRule {
		return alertsdb.WaAlertRule{TargetType: targetType, TargetID: targetID}
	}

	if !targetMatches(rule("BIG_MATCH", ""), "h", "a", "m1", true, false, false, false) {
		t.Fatal("big match must match")
	}
	if targetMatches(rule("BIG_MATCH", ""), "h", "a", "m1", false, false, false, false) {
		t.Fatal("non-big match must not match")
	}

	if !targetMatches(rule("FAV_TEAM", "a"), "h", "a", "m1", false, false, false, false) {
		t.Fatal("explicit favorite team id must match")
	}
	if targetMatches(rule("FAV_TEAM", "other"), "h", "a", "m1", false, false, false, false) {
		t.Fatal("unrelated team must not match")
	}
	if !targetMatches(rule("FAV_TEAM", ""), "h", "a", "m1", false, false, true, false) {
		t.Fatal("resolved favorite team must match")
	}

	if !targetMatches(rule("PINNED_MATCH", "m1"), "h", "a", "m1", false, false, false, false) {
		t.Fatal("explicit pinned match must match")
	}
	if !targetMatches(rule("PINNED_MATCH", ""), "h", "a", "m1", false, false, false, true) {
		t.Fatal("resolved pinned match must match")
	}
	if targetMatches(rule("UNKNOWN", ""), "h", "a", "m1", true, true, true, true) {
		t.Fatal("unknown target type must not match")
	}
}

type fakeDeduper struct {
	err   error
	seen  map[string]bool
	calls int32
}

func (f *fakeDeduper) Claim(_ context.Context, key string, _ time.Duration) (bool, error) {
	atomic.AddInt32(&f.calls, 1)
	if f.err != nil {
		return false, f.err
	}
	if f.seen == nil {
		f.seen = map[string]bool{}
	}
	if f.seen[key] {
		return false, nil
	}
	f.seen[key] = true
	return true, nil
}

func TestNotifySendsOnceViaWAHA(t *testing.T) {
	var hits int32
	var gotPath, gotKey string
	var body struct {
		Session string `json:"session"`
		ChatID  string `json:"chatId"`
		Text    string `json:"text"`
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		gotPath = r.URL.Path
		gotKey = r.Header.Get("X-Api-Key")
		_ = json.NewDecoder(r.Body).Decode(&body)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	engine := NewEngine(nil, nil, NewWAHAClient(srv.URL, "secret", "default", srv.Client()), &fakeDeduper{}, nil)
	rule := alertsdb.WaAlertRule{ID: uuid.New(), PhoneE164: "6281234567890", ConditionType: "GOAL_OR_RED"}

	engine.notify(context.Background(), rule, "m1", "goal-1", "hello")
	engine.notify(context.Background(), rule, "m1", "goal-1", "hello")

	if hits != 1 {
		t.Fatalf("waha hits = %d, want 1 (dedup)", hits)
	}
	if gotPath != "/api/sendText" || gotKey != "secret" {
		t.Fatalf("path=%q key=%q", gotPath, gotKey)
	}
	if body.Session != "default" || body.ChatID != "6281234567890@c.us" || body.Text != "hello" {
		t.Fatalf("body = %+v", body)
	}
}

func TestNotifyToleratesWAHAFailure(t *testing.T) {
	var hits int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer srv.Close()

	engine := NewEngine(nil, nil, NewWAHAClient(srv.URL, "", "", srv.Client()), &fakeDeduper{}, nil)
	rule := alertsdb.WaAlertRule{ID: uuid.New(), PhoneE164: "6281234567890"}
	engine.notify(context.Background(), rule, "m1", "e1", "hello")

	if hits != 1 {
		t.Fatalf("waha hits = %d, want 1", hits)
	}
}

func TestNotifySkipsWhenDedupFails(t *testing.T) {
	var hits int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	engine := NewEngine(nil, nil, NewWAHAClient(srv.URL, "", "", srv.Client()), &fakeDeduper{err: errors.New("redis down")}, nil)
	engine.notify(context.Background(), alertsdb.WaAlertRule{ID: uuid.New(), PhoneE164: "6281234567890"}, "m1", "e1", "hello")

	if hits != 0 {
		t.Fatalf("waha hits = %d, want 0 when dedup is unavailable", hits)
	}
}

func TestNotifyWithoutDeduperStillSends(t *testing.T) {
	var hits int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
	}))
	defer srv.Close()

	engine := NewEngine(nil, nil, NewWAHAClient(srv.URL, "", "", srv.Client()), nil, nil)
	engine.notify(context.Background(), alertsdb.WaAlertRule{ID: uuid.New(), PhoneE164: "6281234567890"}, "m1", "e1", "hello")

	if hits != 1 {
		t.Fatalf("waha hits = %d, want 1", hits)
	}
}

func TestNormalizePhone(t *testing.T) {
	for raw, want := range map[string]string{"+6281234567890": "6281234567890", " 6281234567890 ": "6281234567890"} {
		got, err := normalizePhone(raw)
		if err != nil || got != want {
			t.Fatalf("normalizePhone(%q) = %q, %v", raw, got, err)
		}
	}
	for _, raw := range []string{"", "123", "62812abc7890", "6281234567890123456"} {
		if _, err := normalizePhone(raw); err == nil {
			t.Fatalf("normalizePhone(%q) expected error", raw)
		}
	}
}

func TestGoalTextIncludesMatchPayload(t *testing.T) {
	ev := eventbus.MatchEventOccurred{
		EventType:  "goal",
		HomeTeam:   "Persija",
		AwayTeam:   "Bali United",
		HomeScore:  2,
		AwayScore:  1,
		Minute:     "75'",
		PlayerName: "Riko",
	}
	text := goalText(ev)
	for _, want := range []string{"GOAL", "Persija", "2-1", "Bali United", "75'", "Riko"} {
		if !strings.Contains(text, want) {
			t.Fatalf("goal text %q missing %q", text, want)
		}
	}
	ev.EventType = "red"
	if red := goalText(ev); !strings.Contains(red, "RED CARD") {
		t.Fatalf("red text = %q", red)
	}
}
