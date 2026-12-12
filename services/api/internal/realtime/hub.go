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
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/pitchpulse/api/internal/platform/eventbus"
)

const (
	clientBuffer   = 32
	heartbeatEvery = 25 * time.Second
)

// Hub fans eventbus publications out to connected SSE clients.
type Hub struct {
	bus       *eventbus.Bus
	heartbeat time.Duration

	mu      sync.RWMutex
	clients map[*client]struct{}
}

// client is one SSE stream. A nil matches set means "every match".
type client struct {
	matches map[string]struct{}
	frames  chan []byte
}

// NewHub creates a hub reading from bus. Call Run to start consuming.
func NewHub(bus *eventbus.Bus) *Hub {
	return &Hub{
		bus:       bus,
		heartbeat: heartbeatEvery,
		clients:   make(map[*client]struct{}),
	}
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

	c := &client{matches: parseIDs(r.URL.Query().Get("ids")), frames: make(chan []byte, clientBuffer)}
	h.add(c)
	defer h.remove(c)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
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
	defer h.mu.RUnlock()
	for c := range h.clients {
		if c.matches != nil {
			if _, ok := c.matches[matchID]; !ok {
				continue
			}
		}
		select {
		case c.frames <- frame:
		default: // drop for slow clients instead of stalling ingestion
		}
	}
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
