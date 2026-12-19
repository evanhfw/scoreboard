package ingestion

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/singleflight"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/matchesdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/eventbus"
)

var wib = time.FixedZone("WIB", 7*60*60)

// Store is the subset of matchesdb.Queries that ingestion writes through.
type Store interface {
	UpsertLeague(ctx context.Context, arg matchesdb.UpsertLeagueParams) error
	UpsertTeam(ctx context.Context, arg matchesdb.UpsertTeamParams) error
	EnsureTeam(ctx context.Context, arg matchesdb.EnsureTeamParams) error
	UpsertMatch(ctx context.Context, arg matchesdb.UpsertMatchParams) error
	UpsertMatchReturningRevision(ctx context.Context, arg matchesdb.UpsertMatchParams) (int64, error)
	BumpMatchRevision(ctx context.Context, id string) (int64, error)
	ListTrackedLiveMatches(ctx context.Context) ([]matchesdb.TrackedLiveMatchRow, error)
	UpdateMatchDetails(ctx context.Context, arg matchesdb.UpdateMatchDetailsParams) error
	UpsertMatchEvent(ctx context.Context, arg matchesdb.UpsertMatchEventParams) error
	UpsertStanding(ctx context.Context, arg matchesdb.UpsertStandingParams) error
	UpsertPlayer(ctx context.Context, arg matchesdb.UpsertPlayerParams) error
}

// Publisher is the Event Bus surface ingestion needs.
type Publisher interface {
	PublishEvent(ev eventbus.MatchEventOccurred)
	PublishState(st eventbus.MatchStateUpdated)
}

// Poller runs the adaptive sync-to-Postgres loop.
type Poller struct {
	provider        FootballDataProvider
	store           Store
	bus             Publisher
	metrics         *eventbus.OpsStats
	leader          LeaderElector
	invalidateMatch func(ctx context.Context, matchID string)
	txHook          TxCommitHook
	log             *slog.Logger

	liveEvery     time.Duration
	upcomingEvery time.Duration
	idleEvery     time.Duration

	group     singleflight.Group
	catalog   catalog
	refreshes refreshCache

	prev                map[string]matchSnapshot
	summarized          map[string]string
	history             map[string]map[string][]int
	lastPreviousDayPoll map[string]time.Time
	lastStandings       time.Time
	lastRoster          time.Time

	now func() time.Time
}

// NewPoller wires the ESPN provider and Postgres store from runtime config.
func NewPoller(cfg config.Config, pool *pgxpool.Pool, bus Publisher, log *slog.Logger) (*Poller, error) {
	if pool == nil {
		return nil, fmt.Errorf("ingestion: nil database pool")
	}
	client, err := espnHTTPClient(cfg.ESPNProxyURL)
	if err != nil {
		return nil, err
	}
	provider, err := NewESPNProvider("", cfg.BroadcastsPath, client)
	if err != nil {
		return nil, err
	}
	live, upcoming, idle := durations(cfg)
	return newPoller(provider, newPGStore(pool), bus, live, upcoming, idle, log), nil
}

// SetMetrics attaches operational poll/write metrics.
func (p *Poller) SetMetrics(m *eventbus.OpsStats) {
	p.metrics = m
}

// SetLeaderElector restricts polling to the single active leader replica.
func (p *Poller) SetLeaderElector(l LeaderElector) {
	p.leader = l
}

// SetMatchInvalidator invalidates cached match details immediately after commit.
func (p *Poller) SetMatchInvalidator(fn func(ctx context.Context, matchID string)) {
	p.invalidateMatch = fn
}

// SetTxCommitHook registers an atomic in-transaction hook (e.g. WA alert outbox writes).
func (p *Poller) SetTxCommitHook(fn TxCommitHook) {
	p.txHook = fn
}

func durations(cfg config.Config) (live, upcoming, idle time.Duration) {
	live, upcoming, idle = time.Duration(cfg.PollLiveSec)*time.Second,
		time.Duration(cfg.PollUpcomingSec)*time.Second,
		time.Duration(cfg.PollIdleSec)*time.Second
	if live <= 0 {
		live = 20 * time.Second
	}
	if upcoming <= 0 {
		upcoming = 300 * time.Second
	}
	if idle <= 0 {
		idle = 1800 * time.Second
	}
	return live, upcoming, idle
}

func newPoller(provider FootballDataProvider, store Store, bus Publisher, live, upcoming, idle time.Duration, log *slog.Logger) *Poller {
	if log == nil {
		log = slog.Default()
	}
	return &Poller{
		refreshes:           refreshCache{expires: make(map[string]time.Time), slots: make(chan struct{}, 4)},
		provider:            provider,
		store:               store,
		bus:                 bus,
		log:                 log,
		liveEvery:           live,
		upcomingEvery:       upcoming,
		idleEvery:           idle,
		prev:                make(map[string]matchSnapshot),
		summarized:          make(map[string]string),
		history:             make(map[string]map[string][]int),
		lastPreviousDayPoll: make(map[string]time.Time),
		now:                 time.Now,
	}
}

// Run polls immediately, then adapts the interval to observed match activity until ctx is done.
func (p *Poller) Run(ctx context.Context) {
	defer func() {
		if p.leader != nil {
			relCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			_ = p.leader.Release(relCtx)
		}
	}()

	timer := time.NewTimer(p.step(ctx))
	defer timer.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			timer.Reset(p.step(ctx))
		}
	}
}

func (p *Poller) intervalFor(live, upcoming bool) time.Duration {
	switch {
	case live:
		return p.liveEvery
	case upcoming:
		return p.upcomingEvery
	default:
		return p.idleEvery
	}
}

func (p *Poller) pollOnce(ctx context.Context) (live, upcoming bool) {
	now := p.now()
	today := now.In(wib).Format("2006-01-02")
	current := make(map[string]matchSnapshot, len(p.prev))
	for id, snap := range p.prev {
		if now.Sub(snap.KickoffAt) < 24*time.Hour {
			current[id] = snap
		}
	}

	trackedByLeague := make(map[string]map[string]matchesdb.TrackedLiveMatchRow)
	if tracked, err := p.store.ListTrackedLiveMatches(ctx); err != nil {
		p.log.Warn("ingestion_list_tracked_live_failed", "err", err)
	} else {
		for _, row := range tracked {
			if trackedByLeague[row.LeagueID] == nil {
				trackedByLeague[row.LeagueID] = make(map[string]matchesdb.TrackedLiveMatchRow)
			}
			trackedByLeague[row.LeagueID][row.ID] = row
		}
	}

	leagues := slices.Clone(p.provider.Leagues())
	configured := len(leagues)
	extra := p.extraBoards(ctx, now)
	for _, board := range extra {
		leagues = append(leagues, board.League)
	}
	okCount, failCount := 0, 0
	for i, league := range leagues {
		if ctx.Err() != nil {
			return false, false
		}
		pollStart := time.Now()
		var sb Scoreboard
		var err error
		if i < configured {
			sb, err = p.fetchLeagueScoreboards(ctx, league, now, trackedByLeague[league.ID])
		} else {
			sb = extra[i-configured]
		}
		if p.metrics != nil {
			p.metrics.RecordPoll(league.ID, time.Since(pollStart), err == nil, now)
		}
		if err != nil {
			failCount++
			p.log.Warn("ingestion_scoreboard_failed", "league", league.ID, "err", err)
			continue
		}
		okCount++
		if sb.League.ID == "" {
			sb.League = league
		}
		if sb.League.BroadcastLabel == "" {
			sb.League.BroadcastLabel = league.BroadcastLabel
		}
		if sb.League.Name == "" {
			sb.League.Name = league.Name
		}
		if i < configured {
			if err := p.store.UpsertLeague(ctx, matchesdb.UpsertLeagueParams{
				ID:             sb.League.ID,
				Name:           sb.League.Name,
				Country:        sb.League.Country,
				LogoUrl:        sb.League.LogoURL,
				BroadcastLabel: sb.League.BroadcastLabel,
			}); err != nil {
				p.log.Warn("ingestion_upsert_league_failed", "league", league.ID, "err", err)
			}
		}
		for _, m := range sb.Matches {
			// Stay on live cadence for ANY live fixture regardless of kickoff calendar day.
			switch m.Status {
			case "LIVE":
				live = true
				upcoming = true
			case "UPCOMING":
				if m.KickoffAt.In(wib).Format("2006-01-02") == today || m.KickoffAt.Sub(now) <= 24*time.Hour {
					upcoming = true
				}
			}

			if i >= configured {
				old, exists := p.prev[m.ID]
				if exists && old.Status == m.Status && old.Minute == m.Minute && old.HomeScore == m.HomeScore && old.AwayScore == m.AwayScore && old.KickoffAt.Equal(m.KickoffAt) {
					continue
				}
			}

			// Fetch provider summary BEFORE opening a database transaction.
			var details MatchDetails
			summaryOK := false
			if i < configured && p.needsSummary(m) {
				fetched, err := fetchWithGroup(&p.group, "summary:"+m.ID, func() (MatchDetails, error) {
					return p.provider.FetchMatchSummary(ctx, league.ID, m.ID)
				})
				if err != nil {
					p.log.Warn("ingestion_summary_failed", "match", m.ID, "err", err)
				} else {
					details = fetched
					summaryOK = true
				}
			}

			snap, committedEvents, committedState, err := p.commitMatch(ctx, m, details, summaryOK, now)
			if err != nil {
				if p.metrics != nil {
					p.metrics.IncFailedWrite()
				}
				p.log.Warn("ingestion_commit_match_failed", "match", m.ID, "err", err)
				continue
			}

			current[m.ID] = snap
			if summaryOK {
				p.summarized[m.ID] = m.Status
			}

			if p.invalidateMatch != nil && (len(committedEvents) > 0 || committedState != nil || summaryOK) {
				p.invalidateMatch(ctx, m.ID)
			}

			if p.bus != nil {
				for _, ev := range committedEvents {
					p.bus.PublishEvent(ev)
				}
				if committedState != nil {
					p.bus.PublishState(*committedState)
				}
			}
		}
	}

	if okCount == 0 && failCount > 0 {
		// Every league failed: retry on the upcoming cadence instead of waiting idle.
		upcoming = true
	}

	if okCount > 0 {
		p.syncStandings(ctx)
		if p.lastRoster.IsZero() || now.Sub(p.lastRoster) >= 12*time.Hour {
			p.lastRoster = now
			if db, ok := p.store.(*pgStore); ok {
				go p.warmRosters(ctx, db)
			}
		}
	}

	p.prev = current
	return live, upcoming
}

func (p *Poller) needsSummary(m MatchInfo) bool {
	if m.Status == "LIVE" {
		return true
	}
	return m.Status == "FINISHED" && p.summarized[m.ID] != "FINISHED"
}

func (p *Poller) syncStandings(ctx context.Context) {
	now := p.now()
	if !p.lastStandings.IsZero() && now.Sub(p.lastStandings) < 30*time.Minute {
		return
	}
	for _, league := range p.provider.Leagues() {
		if err := p.syncLeague(ctx, league, now); err != nil {
			p.log.Warn("ingestion_standings_failed", "league", league.ID, "err", err)
		}
	}
	p.lastStandings = now
}

func (p *Poller) syncLeague(ctx context.Context, league LeagueInfo, now time.Time) error {
	rows, err := p.provider.FetchStandings(ctx, league.ID, "")
	if err != nil {
		return err
	}
	history := p.leagueHistory(ctx, rows, now)
	for _, row := range rows {
		var progression []byte
		if series := history[row.TeamID]; len(series) > 0 && completeHistory(series, row) {
			progression, _ = json.Marshal(series)
		}
		shortName := row.TeamShortName
		if shortName == "" {
			shortName = row.TeamName
		}
		if row.TeamName != "" {
			if isDomesticLeague(row.LeagueID) {
				if err := p.store.UpsertTeam(ctx, matchesdb.UpsertTeamParams{
					ID:        row.TeamID,
					LeagueID:  row.LeagueID,
					Name:      row.TeamName,
					ShortName: shortName,
					LogoUrl:   row.TeamLogo,
					FormLast5: row.Form,
				}); err != nil {
					p.log.Warn("ingestion_upsert_standing_team_failed", "team", row.TeamID, "err", err)
				}
			} else if err := p.store.EnsureTeam(ctx, matchesdb.EnsureTeamParams{
				ID:        row.TeamID,
				LeagueID:  row.LeagueID,
				Name:      row.TeamName,
				ShortName: shortName,
				LogoUrl:   row.TeamLogo,
			}); err != nil {
				p.log.Warn("ingestion_ensure_standing_team_failed", "team", row.TeamID, "err", err)
			}
		}
		if err := p.store.UpsertStanding(ctx, matchesdb.UpsertStandingParams{
			LeagueID:        row.LeagueID,
			Season:          row.Season,
			TeamID:          row.TeamID,
			Rank:            databaseStat(row.Rank),
			Played:          databaseStat(row.Played),
			Won:             databaseStat(row.Won),
			Drawn:           databaseStat(row.Drawn),
			Lost:            databaseStat(row.Lost),
			Gf:              databaseStat(row.GF),
			Ga:              databaseStat(row.GA),
			Gd:              databaseStat(row.GD),
			Points:          databaseStat(row.Points),
			Form:            row.Form,
			ProgressionJson: progression,
		}); err != nil {
			p.log.Warn("ingestion_upsert_standing_failed", "team", row.TeamID, "err", err)
		}
	}
	return nil
}

// Treat provider values outside PostgreSQL integer bounds as missing stats.
func databaseStat(value int) int32 {
	if value < math.MinInt32 || value > math.MaxInt32 {
		return 0
	}
	return int32(value)
}

func saveRoster(ctx context.Context, st Store, teamID string, players []PlayerInfo) error {
	for _, player := range players {
		stats, err := json.Marshal(player.Stats)
		if err != nil || len(stats) == 0 || string(stats) == "null" {
			stats = []byte("{}")
		}
		if err := st.UpsertPlayer(ctx, matchesdb.UpsertPlayerParams{
			ID:           player.ID,
			TeamID:       teamID,
			Name:         player.Name,
			Position:     player.Position,
			JerseyNumber: databaseStat(player.Jersey),
			Goals:        databaseStat(player.Goals),
			Assists:      databaseStat(player.Assists),
			StatsJson:    stats,
		}); err != nil {
			return err
		}
	}
	return nil
}

func defaultJSON(raw json.RawMessage, fallback string) []byte {
	if len(raw) == 0 || string(raw) == "null" {
		return []byte(fallback)
	}
	return raw
}

func fetchWithGroup[T any](g *singleflight.Group, key string, fn func() (T, error)) (T, error) {
	v, err, _ := g.Do(key, func() (any, error) { return fn() })
	if err != nil {
		var zero T
		return zero, err
	}
	out, ok := v.(T)
	if !ok {
		var zero T
		return zero, fmt.Errorf("singleflight: unexpected result type %T", v)
	}
	return out, nil
}
