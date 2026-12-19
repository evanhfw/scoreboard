package ingestion

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/jackc/pgx/v5"
)

// A single ESPN scoreboard covers the catalog. Never fan out a live poll
// into one upstream request for every league.
type catalog struct {
	byID     map[string]LeagueInfo
	updated  time.Time
	previous time.Time
}

func (p *Poller) extraBoards(ctx context.Context, now time.Time) []Scoreboard {
	espn, ok := p.provider.(*ESPNProvider)
	if !ok {
		return nil
	}
	if now.Sub(p.catalog.updated) >= 24*time.Hour {
		var data struct {
			Leagues []struct {
				ID    string     `json:"id"`
				Slug  string     `json:"slug"`
				Name  string     `json:"name"`
				Logos []espnLogo `json:"logos"`
			} `json:"leagues"`
		}
		err := espn.getJSON(ctx, espn.BaseURL+"/apis/site/v2/leagues/dropdown?lang=en&region=us&sport=soccer", &data)
		if err != nil || len(data.Leagues) == 0 {
			p.log.Warn("league_catalog_failed", "err", err)
		} else {
			extra := make(map[string]LeagueInfo)
			for _, l := range data.Leagues {
				if _, known := espn.broadcasts[l.Slug]; known || l.ID == "" || l.Slug == "" || l.Name == "" {
					continue
				}
				info := LeagueInfo{ID: l.Slug, Name: l.Name, LogoURL: firstLogo(l.Logos)}
				if err := p.store.UpsertLeague(ctx, matchesdb.UpsertLeagueParams{ID: info.ID, Name: info.Name, LogoUrl: info.LogoURL}); err != nil {
					p.log.Warn("catalog_write_failed", "league", l.Slug, "err", err)
					continue
				}
				extra[l.ID] = info
			}
			p.catalog.byID = extra
			p.catalog.updated = now
		}
	}
	if len(p.catalog.byID) == 0 {
		return nil
	}
	dates := []time.Time{now}
	previous := now.AddDate(0, 0, -1)
	if now.Sub(p.catalog.previous) >= 30*time.Minute || now.Hour() < 7 || p.catalog.previous.Day() != now.Day() {
		dates = append(dates, previous)
	} else {
		for _, snap := range p.prev {
			if snap.Status == "LIVE" && snap.KickoffAt.In(now.Location()).Format("20060102") != now.Format("20060102") {
				dates = append(dates, previous)
				break
			}
		}
	}
	boards := make(map[string]*Scoreboard)
	seen := make(map[string]bool)
	for _, date := range dates {
		var data espnScoreboard
		endpoint := espn.BaseURL + "/apis/site/v2/sports/soccer/all/scoreboard?limit=500&dates=" + date.Format("20060102")
		if err := espn.getJSON(ctx, endpoint, &data); err != nil {
			p.log.Warn("catalog_scoreboard_failed", "err", err)
			continue
		}
		if date.Equal(previous) {
			p.catalog.previous = now
		}
		for _, ev := range data.Events {
			_, rest, _ := strings.Cut(ev.UID, "~l:")
			id, _, _ := strings.Cut(rest, "~")
			league, ok := p.catalog.byID[id]
			if !ok || seen[ev.ID] {
				continue
			}
			match, ok := parseScoreboardEvent(league.ID, ev)
			if !ok {
				continue
			}
			seen[ev.ID] = true
			if boards[id] == nil {
				boards[id] = &Scoreboard{League: league}
			}
			boards[id].Matches = append(boards[id].Matches, match)
		}
	}
	out := make([]Scoreboard, 0, len(boards))
	for _, board := range boards {
		out = append(out, *board)
	}
	return out
}

// Bound concurrent on-demand work. Keys are only derived from stored IDs.
type refreshCache struct {
	seasons map[string]seasonInfo
	players map[string]PlayerStats
	mu      sync.Mutex
	expires map[string]time.Time
	slots   chan struct{}
}

func (p *Poller) refresh(ctx context.Context, key string, ttl time.Duration, load func() error) error {
	_, err, _ := p.group.Do(key, func() (any, error) {
		cache := &p.refreshes
		cache.mu.Lock()
		fresh := time.Now().Before(cache.expires[key])
		cache.mu.Unlock()
		if fresh {
			return nil, nil
		}
		select {
		case cache.slots <- struct{}{}:
			defer func() { <-cache.slots }()
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		err := load()
		cache.mu.Lock()
		if err == nil {
			now := time.Now()
			if len(cache.expires) >= 1024 {
				for k, expires := range cache.expires {
					if !expires.After(now) {
						delete(cache.expires, k)
						delete(cache.players, k)
						delete(cache.seasons, k)
					}
				}
			}
			cache.expires[key] = now.Add(ttl)
		}
		cache.mu.Unlock()
		return nil, err
	})
	return err
}

func (p *Poller) RefreshLeague(ctx context.Context, league string) error {
	if _, ok := p.provider.(*ESPNProvider); !ok {
		return nil
	}
	for _, known := range p.provider.Leagues() {
		if known.ID == league {
			return nil
		}
	}
	return p.refresh(ctx, "table:"+league, 30*time.Minute, func() error {
		// Use a private history cache, independent of the live poll loop.
		worker := newPoller(p.provider, p.store, nil, 0, 0, 0, p.log)
		return worker.syncLeague(ctx, LeagueInfo{ID: league}, p.now())
	})
}

func (p *Poller) RefreshRoster(ctx context.Context, league, team string) error {
	return p.refresh(ctx, "squad:"+league+":"+team, 12*time.Hour, func() error {
		players, err := p.provider.FetchTeamRoster(ctx, url.PathEscape(league), url.PathEscape(team))
		if err != nil {
			return err
		}
		if len(players) == 0 {
			return nil
		}
		if db, ok := p.store.(TxStore); ok {
			return db.InTx(ctx, func(st Store, _ pgx.Tx) error { return saveRoster(ctx, st, team, players) })
		}
		return saveRoster(ctx, p.store, team, players)
	})
}

// Warm squads for every team in the configured tables, including those with
// no fixture today. Remaining teams are loaded when their squad is opened.
func (p *Poller) warmRosters(ctx context.Context, db *pgStore) {
	var leagues []string
	for _, league := range p.provider.Leagues() {
		leagues = append(leagues, league.ID)
	}
	rows, err := db.pool.Query(ctx, "SELECT id,league_id FROM teams WHERE league_id=ANY($1) ORDER BY id", leagues)
	if err != nil {
		p.log.Warn("roster_teams_failed", "err", err)
		return
	}
	var teams []TeamInfo
	for rows.Next() {
		var t TeamInfo
		if err := rows.Scan(&t.ID, &t.LeagueID); err != nil {
			rows.Close()
			p.log.Warn("roster_team_failed", "err", err)
			return
		}
		teams = append(teams, t)
	}
	if err := rows.Err(); err != nil {
		p.log.Warn("roster_teams_failed", "err", err)
		return
	}
	for _, team := range teams {
		if ctx.Err() != nil {
			return
		}
		if err := p.RefreshRoster(ctx, team.LeagueID, team.ID); err != nil {
			p.log.Warn("ingestion_roster_failed", "team", team.ID, "err", err)
		}
	}
}

// Fetch the full timeline on demand for competitions covered by the global feed.
func (p *Poller) RefreshSummary(ctx context.Context, league, id, status string, missingScorers bool) bool {
	for _, known := range p.provider.Leagues() {
		if known.ID == league && !missingScorers {
			return false
		}
	}
	ttl := 20 * time.Second
	if status == "FINISHED" {
		ttl = 12 * time.Hour
	}
	err := p.refresh(ctx, "detail:"+id+":"+status, ttl, func() error {
		details, err := p.provider.FetchMatchSummary(ctx, league, id)
		if err != nil {
			return err
		}
		db, ok := p.store.(TxStore)
		if !ok {
			return fmt.Errorf("match details require a transactional store")
		}
		return db.InTx(ctx, func(st Store, tx pgx.Tx) error {
			return saveDetails(ctx, st, tx, id, details)
		})
	})
	return err == nil
}
