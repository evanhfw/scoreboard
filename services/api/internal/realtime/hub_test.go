package realtime

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

func startStream(t *testing.T, bus *eventbus.Bus, ids string) (*Hub, *httptest.Server, <-chan string) {
	t.Helper()

	hub := NewHub(bus)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go hub.Run(ctx)

	r := chi.NewRouter()
	RegisterRoutes(r, hub)
	srv := httptest.NewServer(r)
	t.Cleanup(srv.Close)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/api/v1/stream/matches?ids="+ids, nil)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("open stream: %v", err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })

	if got := resp.Header.Get("Content-Type"); got != "text/event-stream" {
		t.Fatalf("content-type = %q", got)
	}
	if got := resp.Header.Get("X-Accel-Buffering"); got != "no" {
		t.Fatalf("x-accel-buffering = %q", got)
	}

	sc := bufio.NewScanner(resp.Body)
	frames := make(chan string)
	go func() {
		defer close(frames)
		var frame strings.Builder
		for sc.Scan() {
			line := sc.Text()
			if line == "" {
				if frame.Len() > 0 {
					frames <- frame.String()
					frame.Reset()
				}
				continue
			}
			frame.WriteString(line)
			frame.WriteByte('\n')
		}
	}()

	if first := <-frames; first != ": connected\n" {
		t.Fatalf("first frame = %q", first)
	}
	waitFor(t, func() bool { return hub.clientCount() == 1 })
	return hub, srv, frames
}

func TestHubFanoutAndFilter(t *testing.T) {
	bus := eventbus.New(8)
	_, _, frames := startStream(t, bus, "m1")

	bus.PublishEvent(eventbus.MatchEventOccurred{EventID: "e1", MatchID: "m1", EventType: "goal"})
	bus.PublishEvent(eventbus.MatchEventOccurred{EventID: "e2", MatchID: "m2", EventType: "goal"})

	if got := <-frames; got != "event: match\ndata: {\"event_id\":\"e1\",\"match_id\":\"m1\",\"league_id\":\"\",\"home_team_id\":\"\",\"away_team_id\":\"\",\"home_team\":\"\",\"away_team\":\"\",\"home_score\":0,\"away_score\":0,\"minute\":\"\",\"event_type\":\"goal\",\"side\":\"\",\"player_name\":\"\",\"detail\":\"\",\"is_big_match\":false,\"occurred_at\":\"0001-01-01T00:00:00Z\"}\n" {
		t.Fatalf("match frame = %q", got)
	}

	// m2 must be filtered out; the next frame is m1's state update.
	bus.PublishState(eventbus.MatchStateUpdated{MatchID: "m2", Status: "LIVE"})
	bus.PublishState(eventbus.MatchStateUpdated{MatchID: "m1", Status: "LIVE", Minute: "12'"})
	got := <-frames
	if !strings.HasPrefix(got, "event: state\ndata: ") || !strings.Contains(got, `"match_id":"m1"`) {
		t.Fatalf("state frame = %q", got)
	}
}

func TestHubNoFilterDeliversEveryMatch(t *testing.T) {
	bus := eventbus.New(8)
	_, _, frames := startStream(t, bus, "")

	bus.PublishState(eventbus.MatchStateUpdated{MatchID: "m2", Status: "LIVE"})
	if got := <-frames; !strings.Contains(got, `"match_id":"m2"`) {
		t.Fatalf("frame = %q", got)
	}
}

func TestHubDisconnectCleanup(t *testing.T) {
	bus := eventbus.New(8)
	hub := NewHub(bus)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go hub.Run(ctx)

	r := chi.NewRouter()
	RegisterRoutes(r, hub)
	srv := httptest.NewServer(r)
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/stream/matches")
	if err != nil {
		t.Fatalf("open stream: %v", err)
	}
	waitFor(t, func() bool { return hub.clientCount() == 1 })

	_ = resp.Body.Close()
	waitFor(t, func() bool { return hub.clientCount() == 0 })

	// Hub keeps serving new clients after a disconnect.
	resp2, err := http.Get(srv.URL + "/api/v1/stream/matches")
	if err != nil {
		t.Fatalf("reopen stream: %v", err)
	}
	defer func() { _ = resp2.Body.Close() }()
	waitFor(t, func() bool { return hub.clientCount() == 1 })
}

func TestHubHeartbeat(t *testing.T) {
	bus := eventbus.New(8)
	hub := NewHub(bus)
	hub.heartbeat = 5 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go hub.Run(ctx)

	r := chi.NewRouter()
	RegisterRoutes(r, hub)
	srv := httptest.NewServer(r)
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/api/v1/stream/matches")
	if err != nil {
		t.Fatalf("open stream: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	sc := bufio.NewScanner(resp.Body)
	var sawPing bool
	for sc.Scan() {
		if sc.Text() == ": ping" {
			sawPing = true
			break
		}
	}
	if !sawPing {
		t.Fatal("no heartbeat comment observed")
	}
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatal("condition not met before deadline")
		}
		time.Sleep(2 * time.Millisecond)
	}
}
