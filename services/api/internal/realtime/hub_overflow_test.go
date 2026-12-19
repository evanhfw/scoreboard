package realtime

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

type blockingRecorder struct {
	mu      sync.Mutex
	headers http.Header
	code    int
	buf     strings.Builder
	flushed chan struct{}
	release chan struct{}
	first   sync.Once
}

func newBlockingRecorder() *blockingRecorder {
	return &blockingRecorder{
		headers: make(http.Header),
		flushed: make(chan struct{}),
		release: make(chan struct{}),
	}
}

func (b *blockingRecorder) Header() http.Header { return b.headers }
func (b *blockingRecorder) WriteHeader(code int) {
	b.mu.Lock()
	b.code = code
	b.mu.Unlock()
}
func (b *blockingRecorder) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}
func (b *blockingRecorder) Flush() {
	b.first.Do(func() {
		close(b.flushed)
		<-b.release
	})
}
func (b *blockingRecorder) BodyString() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

func TestHubOverflowSignalsResyncAndClosesStream(t *testing.T) {
	bus := eventbus.New(32)
	hub := NewHub(bus)
	hub.clientBuffer = 1
	hub.heartbeat = time.Hour

	var dropCallbacks int
	var dropMu sync.Mutex
	hub.SetOnDrop(func() {
		dropMu.Lock()
		dropCallbacks++
		dropMu.Unlock()
	})

	reqCtx, cancelReq := context.WithCancel(context.Background())
	defer cancelReq()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/stream/matches", nil).WithContext(reqCtx)
	rec := newBlockingRecorder()
	release := sync.OnceFunc(func() { close(rec.release) })
	defer release()

	done := make(chan struct{})
	go func() {
		defer close(done)
		hub.handleStream(rec, req)
	}()

	// Wait until client connects and receives initial ": connected".
	select {
	case <-rec.flushed:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for SSE client connection")
	}

	// Hold the initial flush so the second frame always overflows the one-slot buffer.
	for i := 0; i < 2; i++ {
		hub.broadcast("state", eventbus.MatchStateUpdated{
			MatchID:   "m1",
			Status:    "LIVE",
			HomeScore: i,
			Revision:  int64(i + 1),
		}, "m1")
	}

	release()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("expected SSE handler to close stream after buffer overflow")
	}

	if !strings.Contains(rec.Header().Get("Cache-Control"), "no-transform") {
		t.Fatal("SSE must disable buffering by compression middleware")
	}
	body := rec.BodyString()
	if !strings.Contains(body, "event: resync") {
		t.Fatalf("expected resync event in SSE body, got:\n%s", body)
	}
	if hub.DroppedCount() == 0 {
		t.Fatal("expected DroppedCount > 0 after overflow")
	}
	dropMu.Lock()
	gotCallbacks := dropCallbacks
	dropMu.Unlock()
	if gotCallbacks == 0 {
		t.Fatal("expected onDrop callback to be invoked")
	}
}
