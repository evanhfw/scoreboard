// Package realtime fans match events out to Server-Sent Events clients.
package realtime

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

const (
	defaultClientBuffer = 32
	heartbeatEvery      = 25 * time.Second
)

var resyncFrame = []byte("event: resync\ndata: {\"reason\":\"overflow\"}\n\n")

// Hub fans eventbus publications out to connected SSE clients.
type Hub struct {
	bus          *eventbus.Bus
	heartbeat    time.Duration
	clientBuffer int
	onDrop       func()
	dropped      atomic.Int64

	mu      sync.RWMutex
	clients map[*client]struct{}
}

// client is one SSE stream. A nil matches set means "every match".
type client struct {
	matches    map[string]struct{}
	frames     chan []byte
	overflow   chan struct{}
	overflowed sync.Once
}

func (c *client) markOverflow() {
	c.overflowed.Do(func() {
		close(c.overflow)
	})
}

// NewHub creates a hub reading from bus. Call Run to start consuming.
func NewHub(bus *eventbus.Bus) *Hub {
	return &Hub{
		bus:          bus,
		heartbeat:    heartbeatEvery,
		clientBuffer: defaultClientBuffer,
		clients:      make(map[*client]struct{}),
	}
}

// SetOnDrop registers a callback invoked when an SSE client buffer overflows.
func (h *Hub) SetOnDrop(fn func()) {
	h.mu.Lock()
	h.onDrop = fn
	h.mu.Unlock()
}

// DroppedCount returns total dropped SSE frames.
func (h *Hub) DroppedCount() int64 {
	return h.dropped.Load()
}

// Run consumes eventbus publications until ctx is cancelled.
func (h *Hub) Run(ctx context.Context) {
	events, unsubEvents := h.bus.SubscribeEvents()
	defer unsubEvents()
	states, unsubStates := h.bus.SubscribeStates()
	defer unsubStates()

	for {
		select {
		case <-ctx.Done():
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			h.broadcast("match", ev, ev.MatchID)
		case st, ok := <-states:
			if !ok {
				return
			}
			h.broadcast("state", st, st.MatchID)
		}
	}
}

// RegisterRoutes mounts the SSE endpoint on r.
func RegisterRoutes(r chi.Router, hub *Hub) {
	r.Get("/api/v1/stream/matches", hub.handleStream)
}

func (h *Hub) handleStream(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	bufSize := h.clientBuffer
	if bufSize <= 0 {
		bufSize = defaultClientBuffer
	}
	c := &client{
		matches:  parseIDs(r.URL.Query().Get("ids")),
		frames:   make(chan []byte, bufSize),
		overflow: make(chan struct{}),
	}
	h.add(c)
	defer h.remove(c)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	_, _ = io.WriteString(w, ": connected\n\n")
	flusher.Flush()

	ticker := time.NewTicker(h.heartbeat)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-c.overflow:
			// Signal resync and close the stream so EventSource reconnects and fetches current state.
			_, _ = w.Write(resyncFrame)
			flusher.Flush()
			return
		case frame := <-c.frames:
			if _, err := w.Write(frame); err != nil {
				return
			}
			flusher.Flush()
		case <-ticker.C:
			if _, err := io.WriteString(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (h *Hub) broadcast(event string, payload any, matchID string) {
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}
	frame := []byte(fmt.Sprintf("event: %s\ndata: %s\n\n", event, data))

	h.mu.RLock()
	onDrop := h.onDrop
	for c := range h.clients {
		if c.matches != nil {
			if _, ok := c.matches[matchID]; !ok {
				continue
			}
		}
		select {
		case c.frames <- frame:
		default:
			h.dropped.Add(1)
			if onDrop != nil {
				onDrop()
			}
			c.markOverflow()
		}
	}
	h.mu.RUnlock()
}

func (h *Hub) add(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.clients[c] = struct{}{}
}

func (h *Hub) remove(c *client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.clients, c)
}

func (h *Hub) clientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func parseIDs(raw string) map[string]struct{} {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	ids := make(map[string]struct{})
	for _, id := range strings.Split(raw, ",") {
		if id = strings.TrimSpace(id); id != "" {
			ids[id] = struct{}{}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	return ids
}
