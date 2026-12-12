package ingestion

import (
	"context"
	"encoding/json"
	"time"
)

// LeagueInfo mirrors the leagues table for a competition tracked by the poller.
type LeagueInfo struct {
	ID             string
	Name           string
	Country        string
	LogoURL        string
	BroadcastLabel string
}

// TeamInfo mirrors the teams table.
type TeamInfo struct {
	ID        string
	LeagueID  string
	Name      string
	ShortName string
	LogoURL   string
	Venue     string
	Form      string
}

// MatchInfo is a normalized scoreboard fixture before it is written to Postgres.
type MatchInfo struct {
	ID         string
	LeagueID   string
	HomeTeam   TeamInfo
	AwayTeam   TeamInfo
	KickoffAt  time.Time
	Status     string
	Minute     string
	HomeScore  int
	AwayScore  int
	Stadium    string
	Referee    string
	IsBigMatch bool
}

// EventInfo is a normalized timeline event for a single match.
type EventInfo struct {
	ID         string
	MatchID    string
	Minute     string
	EventType  string
	Side       string
	PlayerID   string
	PlayerName string
	Detail     string
}

// MatchDetails is the optional rich payload fetched from a match summary endpoint.
type MatchDetails struct {
	HomeTeamID string
	AwayTeamID string
	Stats      json.RawMessage
	Lineups    json.RawMessage
	Momentum   json.RawMessage
	Events     []EventInfo
}

// Scoreboard is one league's fixtures for a single date.
type Scoreboard struct {
	League  LeagueInfo
	Matches []MatchInfo
}

// StandingInfo mirrors one standings row.
type StandingInfo struct {
	LeagueID      string
	Season        string
	TeamID        string
	TeamName      string
	TeamShortName string
	TeamLogo      string
	Rank          int
	Played        int
	Won           int
	Drawn         int
	Lost          int
	GF            int
	GA            int
	GD            int
	Points        int
	Form          string
}

// PlayerInfo mirrors one players row, with the numeric stat bag used for radar/per-90.
type PlayerInfo struct {
	ID       string
	TeamID   string
	Name     string
	Position string
	Jersey   int
	Goals    int
	Assists  int
	Stats    map[string]float64
}

// FootballDataProvider is the swap point for ESPN, API-Football or Sportmonks.
type FootballDataProvider interface {
	Leagues() []LeagueInfo
	FetchScoreboard(ctx context.Context, leagueID string, date time.Time) (Scoreboard, error)
	FetchMatchSummary(ctx context.Context, leagueID, matchID string) (MatchDetails, error)
	FetchStandings(ctx context.Context, leagueID, season string) ([]StandingInfo, error)
	FetchTeamRoster(ctx context.Context, leagueID, teamID string) ([]PlayerInfo, error)
}
