package eventbus

import (
	"sync"
	"sync/atomic"
	"time"
)

// MatchEventOccurred is emitted when ingestion detects a new match event (goal, card, etc.).
type MatchEventOccurred struct {
	EventID    string    `json:"event_id"`
	MatchID    string    `json:"match_id"`
	LeagueID   string    `json:"league_id"`
	HomeTeamID string    `json:"home_team_id"`
	AwayTeamID string    `json:"away_team_id"`
	HomeTeam   string    `json:"home_team"`
	AwayTeam   string    `json:"away_team"`
	HomeScore  int       `json:"home_score"`
	AwayScore  int       `json:"away_score"`
	Minute     string    `json:"minute"`
	EventType  string    `json:"event_type"` // goal, yellow, red, sub, shot
	Side       string    `json:"side"`       // home, away
	PlayerID   string    `json:"player_id,omitempty"`
	PlayerName string    `json:"player_name"`
	Detail     string    `json:"detail"`
	IsBigMatch bool      `json:"is_big_match"`
	Revision   int64     `json:"revision,omitempty"`
	OccurredAt time.Time `json:"occurred_at"`
}

// MatchStateUpdated is emitted when match status, score, or minute changes.
type MatchStateUpdated struct {
	MatchID    string    `json:"match_id"`
	LeagueID   string    `json:"league_id"`
	HomeTeamID string    `json:"home_team_id"`
	AwayTeamID string    `json:"away_team_id"`
	HomeTeam   string    `json:"home_team"`
	AwayTeam   string    `json:"away_team"`
	Status     string    `json:"status"` // UPCOMING, LIVE, FINISHED, POSTPONED
	Minute     string    `json:"minute"`
	HomeScore  int       `json:"home_score"`
	AwayScore  int       `json:"away_score"`
	IsBigMatch bool      `json:"is_big_match"`
	Revision   int64     `json:"revision,omitempty"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// Bus is a typed in-process pub/sub with non-blocking drop-on-full safety.
type Bus struct {
	mu         sync.RWMutex
	eventSubs  map[uint64]chan MatchEventOccurred
	stateSubs  map[uint64]chan MatchStateUpdated
	nextSubID  uint64
	bufferSize int
	dropped    atomic.Int64
	onDrop     func()
}

// New creates a new EventBus with the given per-subscriber channel buffer size.
func New(bufferSize int) *Bus {
	if bufferSize <= 0 {
		bufferSize = 64
	}
	return &Bus{
		eventSubs:  make(map[uint64]chan MatchEventOccurred),
		stateSubs:  make(map[uint64]chan MatchStateUpdated),
		bufferSize: bufferSize,
	}
}

// SetOnDrop registers an optional callback invoked whenever a subscriber buffer overflows.
func (b *Bus) SetOnDrop(fn func()) {
	b.mu.Lock()
	b.onDrop = fn
	b.mu.Unlock()
}

// DroppedCount returns the total number of dropped messages across subscribers.
func (b *Bus) DroppedCount() int64 {
	return b.dropped.Load()
}

// SubscribeEvents registers a subscriber for MatchEventOccurred and returns a channel + unsubscribe func.
func (b *Bus) SubscribeEvents() (<-chan MatchEventOccurred, func()) {
	b.mu.Lock()
	defer b.mu.Unlock()
	id := b.nextSubID
	b.nextSubID++
	ch := make(chan MatchEventOccurred, b.bufferSize)
	b.eventSubs[id] = ch
	return ch, func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		if c, ok := b.eventSubs[id]; ok {
			delete(b.eventSubs, id)
			close(c)
		}
	}
}

// PublishEvent broadcasts a MatchEventOccurred without blocking slow subscribers.
func (b *Bus) PublishEvent(ev MatchEventOccurred) {
	b.mu.RLock()
	onDrop := b.onDrop
	for _, ch := range b.eventSubs {
		select {
		case ch <- ev:
		default:
			b.dropped.Add(1)
			if onDrop != nil {
				onDrop()
			}
		}
	}
	b.mu.RUnlock()
}

// SubscribeStates registers a subscriber for MatchStateUpdated and returns a channel + unsubscribe func.
func (b *Bus) SubscribeStates() (<-chan MatchStateUpdated, func()) {
	b.mu.Lock()
	defer b.mu.Unlock()
	id := b.nextSubID
	b.nextSubID++
	ch := make(chan MatchStateUpdated, b.bufferSize)
	b.stateSubs[id] = ch
	return ch, func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		if c, ok := b.stateSubs[id]; ok {
			delete(b.stateSubs, id)
			close(c)
		}
	}
}

// PublishState broadcasts a MatchStateUpdated without blocking slow subscribers.
func (b *Bus) PublishState(st MatchStateUpdated) {
	b.mu.RLock()
	onDrop := b.onDrop
	for _, ch := range b.stateSubs {
		select {
		case ch <- st:
		default:
			b.dropped.Add(1)
			if onDrop != nil {
				onDrop()
			}
		}
	}
	b.mu.RUnlock()
}
