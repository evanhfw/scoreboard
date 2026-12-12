package eventbus

import (
	"testing"
	"time"
)

func TestBusPubSubAndDropOnFull(t *testing.T) {
	bus := New(1)

	evCh, unsubEv := bus.SubscribeEvents()
	defer unsubEv()

	stCh, unsubSt := bus.SubscribeStates()
	defer unsubSt()

	// Publish two events into buffer size 1; second must drop without blocking.
	bus.PublishEvent(MatchEventOccurred{EventID: "e1", MatchID: "m1", OccurredAt: time.Now()})
	bus.PublishEvent(MatchEventOccurred{EventID: "e2", MatchID: "m1", OccurredAt: time.Now()})

	gotEv := <-evCh
	if gotEv.EventID != "e1" {
		t.Fatalf("expected e1, got %s", gotEv.EventID)
	}

	bus.PublishState(MatchStateUpdated{MatchID: "m1", Status: "LIVE", UpdatedAt: time.Now()})
	gotSt := <-stCh
	if gotSt.Status != "LIVE" {
		t.Fatalf("expected LIVE, got %s", gotSt.Status)
	}
}
