package ingestion

import (
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

type matchSnapshot struct {
	ID         string
	LeagueID   string
	HomeTeamID string
	AwayTeamID string
	HomeTeam   string
	AwayTeam   string
	Status     string
	Minute     string
	HomeScore  int
	AwayScore  int
	IsBigMatch bool
	Revision   int64
	KickoffAt  time.Time
	Events     []EventInfo
}

func snapshotFromMatch(m MatchInfo) matchSnapshot {
	return matchSnapshot{
		ID:         m.ID,
		LeagueID:   m.LeagueID,
		HomeTeamID: m.HomeTeam.ID,
		AwayTeamID: m.AwayTeam.ID,
		HomeTeam:   m.HomeTeam.Name,
		AwayTeam:   m.AwayTeam.Name,
		Status:     m.Status,
		Minute:     m.Minute,
		HomeScore:  m.HomeScore,
		AwayScore:  m.AwayScore,
		IsBigMatch: m.IsBigMatch,
		KickoffAt:  m.KickoffAt,
	}
}

// diffSnapshots turns state transitions into bus traffic. A match with no prior
// snapshot is a baseline poll, so it never emits (avoids replaying history).
func diffSnapshots(prev, curr map[string]matchSnapshot, now time.Time) ([]eventbus.MatchEventOccurred, []eventbus.MatchStateUpdated) {
	var events []eventbus.MatchEventOccurred
	var states []eventbus.MatchStateUpdated

	for id, next := range curr {
		before, ok := prev[id]
		if !ok {
			continue
		}
		ev, st := diffMatch(before, next, now)
		events = append(events, ev...)
		if st != nil {
			states = append(states, *st)
		}
	}
	return events, states
}

func diffMatch(before, next matchSnapshot, now time.Time) ([]eventbus.MatchEventOccurred, *eventbus.MatchStateUpdated) {
	var events []eventbus.MatchEventOccurred
	known := make(map[string]bool, len(before.Events))
	for _, ev := range before.Events {
		known[ev.ID] = true
	}
	for _, ev := range next.Events {
		if known[ev.ID] {
			continue
		}
		events = append(events, eventbus.MatchEventOccurred{
			EventID:    ev.ID,
			MatchID:    next.ID,
			LeagueID:   next.LeagueID,
			HomeTeamID: next.HomeTeamID,
			AwayTeamID: next.AwayTeamID,
			HomeTeam:   next.HomeTeam,
			AwayTeam:   next.AwayTeam,
			HomeScore:  next.HomeScore,
			AwayScore:  next.AwayScore,
			Minute:     ev.Minute,
			EventType:  ev.EventType,
			Side:       ev.Side,
			PlayerID:   ev.PlayerID,
			PlayerName: ev.PlayerName,
			Detail:     ev.Detail,
			IsBigMatch: next.IsBigMatch,
			Revision:   next.Revision,
			OccurredAt: now.UTC(),
		})
	}
	var state *eventbus.MatchStateUpdated
	if before.Status != next.Status || before.Minute != next.Minute ||
		before.HomeScore != next.HomeScore || before.AwayScore != next.AwayScore {
		state = &eventbus.MatchStateUpdated{
			MatchID:    next.ID,
			LeagueID:   next.LeagueID,
			HomeTeamID: next.HomeTeamID,
			AwayTeamID: next.AwayTeamID,
			HomeTeam:   next.HomeTeam,
			AwayTeam:   next.AwayTeam,
			Status:     next.Status,
			Minute:     next.Minute,
			HomeScore:  next.HomeScore,
			AwayScore:  next.AwayScore,
			IsBigMatch: next.IsBigMatch,
			Revision:   next.Revision,
			UpdatedAt:  now.UTC(),
		}
	}
	return events, state
}
