package ai

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/aidb"
)

// ErrNotFound means the requested match or team does not exist.
var ErrNotFound = errors.New("not found")

// MatchInfo is the snapshot of one match used for prompt grounding.
type MatchInfo struct {
	ID           string
	LeagueID     string
	LeagueName   string
	HomeTeamID   string
	HomeTeamName string
	HomeForm     string
	AwayTeamID   string
	AwayTeamName string
	AwayForm     string
	KickoffAt    time.Time
	Status       string
	Minute       string
	HomeScore    int
	AwayScore    int
	Stadium      string
	Referee      string
	IsBigMatch   bool
}

// EventInfo is one match event (goal, card, substitution, ...).
type EventInfo struct {
	Minute     string
	Type       string
	Side       string
	PlayerName string
	Detail     string
}

// StandingInfo is one league table row.
type StandingInfo struct {
	TeamID   string
	TeamName string
	Rank     int
	Played   int
	Won      int
	Drawn    int
	Lost     int
	GF       int
	GA       int
	Points   int
}

// PlayerInfo is a lightweight player row for previews.
type PlayerInfo struct {
	Name     string
	Position string
	Goals    int
	Assists  int
}

// TeamInfo is one team snapshot.
type TeamInfo struct {
	ID        string
	LeagueID  string
	Name      string
	ShortName string
	FormLast5 string
}

// MatchBrief is a compact match row used by briefs and copilot context.
type MatchBrief struct {
	ID           string
	LeagueID     string
	KickoffAt    time.Time
	Status       string
	Minute       string
	HomeScore    int
	AwayScore    int
	HomeTeamID   string
	HomeTeamName string
	AwayTeamID   string
	AwayTeamName string
}

// MatchFacts is everything injected into a match-level prompt.
type MatchFacts struct {
	Match      MatchInfo
	Events     []EventInfo
	Standings  []StandingInfo
	TopPlayers map[string][]PlayerInfo
}

// TeamFacts is everything injected into a team-level (daily brief) prompt.
type TeamFacts struct {
	Team     TeamInfo
	Standing *StandingInfo
	Recent   []MatchBrief
	Upcoming []MatchBrief
}

// FavoriteTeam is one team the user follows.
type FavoriteTeam struct {
	TeamID   string
	TeamName string
	LeagueID string
}

// ContextStore loads grounding data from Postgres.
type ContextStore interface {
	MatchFacts(ctx context.Context, matchID string) (*MatchFacts, error)
	TeamFacts(ctx context.Context, teamID string) (*TeamFacts, error)
	FavoriteTeams(ctx context.Context, userID uuid.UUID) ([]FavoriteTeam, error)
	TodayMatches(ctx context.Context, start, end time.Time) ([]MatchBrief, error)
}

// DBStore implements ContextStore with sqlc queries.
type DBStore struct {
	q *aidb.Queries
}

// NewDBStore builds a context store from a connection pool.
func NewDBStore(pool *pgxpool.Pool) *DBStore {
	return &DBStore{q: aidb.New(pool)}
}

func (s *DBStore) MatchFacts(ctx context.Context, matchID string) (*MatchFacts, error) {
	row, err := s.q.GetMatchContext(ctx, matchID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	facts := &MatchFacts{
		Match: MatchInfo{
			ID:           row.ID,
			LeagueID:     row.LeagueID,
			LeagueName:   row.LeagueName,
			HomeTeamID:   row.HomeTeamID,
			HomeTeamName: row.HomeTeamName,
			HomeForm:     row.HomeForm,
			AwayTeamID:   row.AwayTeamID,
			AwayTeamName: row.AwayTeamName,
			AwayForm:     row.AwayForm,
			KickoffAt:    row.KickoffAt,
			Status:       row.Status,
			Minute:       row.Minute,
			HomeScore:    int(row.HomeScore),
			AwayScore:    int(row.AwayScore),
			Stadium:      row.Stadium,
			Referee:      row.Referee,
			IsBigMatch:   row.IsBigMatch,
		},
		TopPlayers: map[string][]PlayerInfo{},
	}

	events, err := s.q.ListMatchEvents(ctx, matchID)
	if err != nil {
		return nil, err
	}
	for _, e := range events {
		facts.Events = append(facts.Events, EventInfo{
			Minute:     e.Minute,
			Type:       e.EventType,
			Side:       e.Side,
			PlayerName: e.PlayerName,
			Detail:     e.Detail,
		})
	}

	standings, err := s.q.ListTeamStandings(ctx, aidb.ListTeamStandingsParams{
		LeagueID: row.LeagueID,
		Column2:  []string{row.HomeTeamID, row.AwayTeamID},
	})
	if err != nil {
		return nil, err
	}
	for _, st := range standings {
		facts.Standings = append(facts.Standings, StandingInfo{
			TeamID:   st.TeamID,
			TeamName: st.TeamName,
			Rank:     int(st.Rank),
			Played:   int(st.Played),
			Won:      int(st.Won),
			Drawn:    int(st.Drawn),
			Lost:     int(st.Lost),
			GF:       int(st.Gf),
			GA:       int(st.Ga),
			Points:   int(st.Points),
		})
	}

	for _, teamID := range []string{row.HomeTeamID, row.AwayTeamID} {
		players, err := s.q.ListTeamTopPlayers(ctx, aidb.ListTeamTopPlayersParams{
			TeamID: teamID,
			Limit:  5,
		})
		if err != nil {
			return nil, err
		}
		for _, p := range players {
			facts.TopPlayers[teamID] = append(facts.TopPlayers[teamID], PlayerInfo{
				Name:     p.Name,
				Position: p.Position,
				Goals:    int(p.Goals),
				Assists:  int(p.Assists),
			})
		}
	}
	return facts, nil
}

func (s *DBStore) TeamFacts(ctx context.Context, teamID string) (*TeamFacts, error) {
	row, err := s.q.GetTeamRow(ctx, teamID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	facts := &TeamFacts{
		Team: TeamInfo{
			ID:        row.ID,
			LeagueID:  row.LeagueID,
			Name:      row.Name,
			ShortName: row.ShortName,
			FormLast5: row.FormLast5,
		},
	}

	standing, err := s.q.GetTeamStanding(ctx, teamID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return nil, err
	default:
		facts.Standing = &StandingInfo{
			TeamID: standing.TeamID,
			Rank:   int(standing.Rank),
			Played: int(standing.Played),
			Won:    int(standing.Won),
			Drawn:  int(standing.Drawn),
			Lost:   int(standing.Lost),
			GF:     int(standing.Gf),
			GA:     int(standing.Ga),
			Points: int(standing.Points),
		}
	}

	recent, err := s.q.ListTeamRecentMatches(ctx, aidb.ListTeamRecentMatchesParams{
		HomeTeamID: teamID,
		Limit:      5,
	})
	if err != nil {
		return nil, err
	}
	for _, m := range recent {
		facts.Recent = append(facts.Recent, matchBrief(m.ID, m.LeagueID, m.KickoffAt, m.Status, m.Minute, m.HomeScore, m.AwayScore, m.HomeTeamID, m.HomeTeamName, m.AwayTeamID, m.AwayTeamName))
	}

	upcoming, err := s.q.ListTeamUpcomingMatches(ctx, aidb.ListTeamUpcomingMatchesParams{
		HomeTeamID: teamID,
		KickoffAt:  time.Now().UTC(),
		Limit:      3,
	})
	if err != nil {
		return nil, err
	}
	for _, m := range upcoming {
		facts.Upcoming = append(facts.Upcoming, matchBrief(m.ID, m.LeagueID, m.KickoffAt, m.Status, m.Minute, m.HomeScore, m.AwayScore, m.HomeTeamID, m.HomeTeamName, m.AwayTeamID, m.AwayTeamName))
	}
	return facts, nil
}

func (s *DBStore) FavoriteTeams(ctx context.Context, userID uuid.UUID) ([]FavoriteTeam, error) {
	rows, err := s.q.ListFavoriteTeams(ctx, userID)
	if err != nil {
		return nil, err
	}
	teams := make([]FavoriteTeam, 0, len(rows))
	for _, r := range rows {
		teams = append(teams, FavoriteTeam{TeamID: r.TeamID, TeamName: r.TeamName, LeagueID: r.LeagueID})
	}
	return teams, nil
}

func (s *DBStore) TodayMatches(ctx context.Context, start, end time.Time) ([]MatchBrief, error) {
	rows, err := s.q.ListMatchesBetween(ctx, aidb.ListMatchesBetweenParams{
		KickoffAt:   start,
		KickoffAt_2: end,
		Limit:       10,
	})
	if err != nil {
		return nil, err
	}
	matches := make([]MatchBrief, 0, len(rows))
	for _, m := range rows {
		matches = append(matches, matchBrief(m.ID, m.LeagueID, m.KickoffAt, m.Status, m.Minute, m.HomeScore, m.AwayScore, m.HomeTeamID, m.HomeTeamName, m.AwayTeamID, m.AwayTeamName))
	}
	return matches, nil
}

func matchBrief(id, leagueID string, kickoff time.Time, status, minute string, homeScore, awayScore int32, homeTeamID, homeTeamName, awayTeamID, awayTeamName string) MatchBrief {
	return MatchBrief{
		ID:           id,
		LeagueID:     leagueID,
		KickoffAt:    kickoff,
		Status:       status,
		Minute:       minute,
		HomeScore:    int(homeScore),
		AwayScore:    int(awayScore),
		HomeTeamID:   homeTeamID,
		HomeTeamName: homeTeamName,
		AwayTeamID:   awayTeamID,
		AwayTeamName: awayTeamName,
	}
}
