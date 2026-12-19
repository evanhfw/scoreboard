package ingestion

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"
)

// isDomesticLeague reports whether an ESPN league slug is a domestic league
// table rather than a continental, international, cup, or friendly competition.
func isDomesticLeague(leagueID string) bool {
	if leagueID == "" {
		return false
	}
	for _, prefix := range []string{
		"uefa.", "afc.", "aff.", "caf.", "concacaf.", "conmebol.",
		"fifa.", "ofc.", "global.", "club.", "friendly.",
	} {
		if strings.HasPrefix(leagueID, prefix) {
			return false
		}
	}
	switch leagueID {
	case "usa.nwsl", "usa.usl.l1", "can.w.nsl":
		return true
	}
	i := strings.LastIndexByte(leagueID, '.')
	if i < 0 || i == len(leagueID)-1 {
		return false
	}
	suffix := leagueID[i+1:]
	return len(suffix) == 1 && suffix[0] >= '1' && suffix[0] <= '9'
}

// Broadcast is one entry in config/broadcasts.json.
type Broadcast struct {
	Name      string `json:"name"`
	Broadcast string `json:"broadcast"`
	Flag      string `json:"flag"`
}

// LeagueOrder is the fixed polling order for the competitions Scoreboard tracks.
var LeagueOrder = []string{"idn.1", "eng.1", "uefa.champions", "esp.1", "ita.1"}

// LoadBroadcasts reads the league -> broadcast label map.
func LoadBroadcasts(path string) (map[string]Broadcast, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read broadcasts config: %w", err)
	}
	var out map[string]Broadcast
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("parse broadcasts config: %w", err)
	}
	return out, nil
}

// defaultLeagues builds the league list in polling order from the config file.
func defaultLeagues(broadcasts map[string]Broadcast) []LeagueInfo {
	seen := make(map[string]bool, len(broadcasts))
	out := make([]LeagueInfo, 0, len(broadcasts))
	for _, id := range LeagueOrder {
		b, ok := broadcasts[id]
		if !ok {
			continue
		}
		seen[id] = true
		out = append(out, LeagueInfo{ID: id, Name: b.Name, BroadcastLabel: b.Broadcast})
	}
	// Any extra configured league is included deterministically after the known ones.
	extra := make([]string, 0, len(broadcasts))
	for id := range broadcasts {
		if !seen[id] {
			extra = append(extra, id)
		}
	}
	sort.Strings(extra)
	for _, id := range extra {
		b := broadcasts[id]
		out = append(out, LeagueInfo{ID: id, Name: b.Name, BroadcastLabel: b.Broadcast})
	}
	return out
}
