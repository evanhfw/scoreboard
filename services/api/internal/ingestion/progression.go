package ingestion

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"time"
)

// ESPN groups scoreboards by calendar year. A single season can span two.
func (p *ESPNProvider) seasonResults(ctx context.Context, league, season string, now time.Time) ([]MatchInfo, error) {
	year, err := strconv.Atoi(season)
	if err != nil || year < 1900 || year > now.Year()+1 {
		return nil, fmt.Errorf("invalid season %q", season)
	}
	var results []MatchInfo
	seen := make(map[string]bool)
	for y := year; y <= min(year+1, now.Year()); y++ {
		url := fmt.Sprintf("%s/apis/site/v2/sports/soccer/%s/scoreboard?dates=%d&limit=500", p.BaseURL, league, y)
		var board espnScoreboard
		if err := p.getJSON(ctx, url, &board); err != nil {
			return nil, err
		}
		for _, event := range board.Events {
			if event.Season.Year != year || seen[event.ID] {
				continue
			}
			m, ok := parseScoreboardEvent(league, event)
			if !ok || m.Status != "FINISHED" || m.KickoffAt.After(now) {
				continue
			}
			seen[event.ID] = true
			results = append(results, m)
		}
	}
	slices.SortFunc(results, func(a, b MatchInfo) int { return a.KickoffAt.Compare(b.KickoffAt) })
	return results, nil
}

func cumulativePoints(results []MatchInfo) map[string][]int {
	histories := make(map[string][]int)
	record := func(id string, scored, conceded int) {
		points := 0
		history := histories[id]
		if len(history) > 0 {
			points = history[len(history)-1]
		}
		if scored > conceded {
			points += 3
		} else if scored == conceded {
			points++
		}
		histories[id] = append(history, points)
	}
	for _, m := range results {
		record(m.HomeTeam.ID, m.HomeScore, m.AwayScore)
		record(m.AwayTeam.ID, m.AwayScore, m.HomeScore)
	}
	return histories
}

func completeHistory(history []int, row StandingInfo) bool {
	return len(history) == row.Played && (len(history) == 0 || history[len(history)-1] == row.Points)
}

func (p *Poller) leagueHistory(ctx context.Context, rows []StandingInfo, now time.Time) map[string][]int {
	provider, ok := p.provider.(interface {
		seasonResults(context.Context, string, string, time.Time) ([]MatchInfo, error)
	})
	if !ok || len(rows) == 0 {
		return nil
	}
	league, season := rows[0].LeagueID, rows[0].Season
	key := league + ":" + season
	previous := p.history[key]
	for _, row := range rows {
		if completeHistory(previous[row.TeamID], row) {
			continue
		}
		results, err := provider.seasonResults(ctx, league, season, now)
		if err != nil {
			p.log.Warn("ingestion_history_failed", "league", league, "err", err)
			return previous
		}
		p.history[key] = cumulativePoints(results)
		return p.history[key]
	}
	return previous
}
