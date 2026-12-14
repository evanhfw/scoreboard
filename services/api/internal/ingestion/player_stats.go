package ingestion

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"time"
)

// PlayerStats is scoped to one ESPN competition, season and phase.
type PlayerStats struct {
	Label  string
	Values map[string]float64
}

type seasonInfo struct {
	Year int
	Type struct{ ID, Name string }
}

// PlayerStats loads advanced stats only when a profile is requested.
func (p *Poller) PlayerStats(ctx context.Context, league, id string) PlayerStats {
	espn, ok := p.provider.(*ESPNProvider)
	if !ok || league == "" || id == "" {
		return PlayerStats{}
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	league = url.PathEscape(league)
	key := "season:" + league
	cache := &p.refreshes
	if err := p.refresh(ctx, key, 6*time.Hour, func() error {
		var board struct{ Leagues []struct{ Season seasonInfo } }
		if err := espn.getJSON(ctx, espn.BaseURL+"/apis/site/v2/sports/soccer/"+league+"/scoreboard", &board); err != nil {
			return err
		}
		if len(board.Leagues) == 0 || board.Leagues[0].Season.Year == 0 || board.Leagues[0].Season.Type.ID == "" {
			return fmt.Errorf("missing ESPN season")
		}
		cache.mu.Lock()
		if cache.seasons == nil {
			cache.seasons = make(map[string]seasonInfo)
		}
		cache.seasons[key] = board.Leagues[0].Season
		cache.mu.Unlock()
		return nil
	}); err != nil {
		return PlayerStats{}
	}
	cache.mu.Lock()
	season := cache.seasons[key]
	cache.mu.Unlock()
	path := fmt.Sprintf("/v2/sports/soccer/leagues/%s/seasons/%d/types/%s/athletes/%s/statistics", league, season.Year, url.PathEscape(season.Type.ID), url.PathEscape(id))
	// The site feed proxy only serves site.api.espn.com. The separate Core
	// statistics API is reachable directly and shares the request deadline.
	core := espn
	if espn.BaseURL == defaultESPNBaseURL {
		core = &ESPNProvider{BaseURL: "https://sports.core.api.espn.com", HTTPClient: http.DefaultClient}
	}
	if err := p.refresh(ctx, path, 30*time.Minute, func() error {
		var payload struct {
			Splits struct {
				Categories []struct {
					Stats []struct {
						Name  string
						Value *float64
					}
				}
			}
		}
		if err := core.getJSON(ctx, core.BaseURL+path, &payload); err != nil {
			return err
		}
		values := map[string]float64{}
		for _, cat := range payload.Splits.Categories {
			for _, stat := range cat.Stats {
				if stat.Value != nil {
					values[stat.Name] = *stat.Value
				}
			}
		}
		cache.mu.Lock()
		if cache.players == nil {
			cache.players = make(map[string]PlayerStats)
		}
		cache.players[path] = PlayerStats{Label: season.Type.Name, Values: values}
		cache.mu.Unlock()
		return nil
	}); err != nil {
		return PlayerStats{}
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	return cache.players[path]
}
