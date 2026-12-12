package ai

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// wib is Asia/Jakarta (UTC+7). Fixed offset avoids tzdata in scratch images.
var wib = time.FixedZone("WIB", 7*60*60)

// DailyBriefSection is one favorite team's brief.
type DailyBriefSection struct {
	TeamID   string `json:"team_id"`
	TeamName string `json:"team_name"`
	Content  string `json:"content"`
}

// DailyBrief merges per-team briefs for a user's favorite teams.
type DailyBrief struct {
	Date   string              `json:"date"`
	Briefs []DailyBriefSection `json:"briefs"`
}

func formatKickoff(t time.Time) string {
	return t.In(wib).Format("02 Jan 2006 15:04 WIB")
}

func renderMatchFacts(facts *MatchFacts) string {
	m := facts.Match
	var b strings.Builder
	fmt.Fprintf(&b, "LAGA: %s vs %s\n", m.HomeTeamName, m.AwayTeamName)
	fmt.Fprintf(&b, "Kompetisi: %s\n", m.LeagueName)
	if m.Status == "LIVE" || m.Status == "FINISHED" {
		fmt.Fprintf(&b, "Status: %s %s — skor %d-%d\n", m.Status, m.Minute, m.HomeScore, m.AwayScore)
	} else {
		fmt.Fprintf(&b, "Status: %s — kickoff %s\n", m.Status, formatKickoff(m.KickoffAt))
	}
	if m.Stadium != "" || m.Referee != "" {
		fmt.Fprintf(&b, "Stadion: %s | Wasit: %s\n", m.Stadium, m.Referee)
	}
	fmt.Fprintf(&b, "Form 5 laga terakhir: %s %s | %s %s\n", m.HomeTeamName, m.HomeForm, m.AwayTeamName, m.AwayForm)

	if len(facts.Standings) > 0 {
		b.WriteString("Klasemen:\n")
		for _, s := range facts.Standings {
			fmt.Fprintf(&b, "- %s: peringkat %d, %d poin dari %d laga (%d-%d-%d), selisih gol %d\n",
				s.TeamName, s.Rank, s.Points, s.Played, s.Won, s.Drawn, s.Lost, s.GF-s.GA)
		}
	}

	for _, team := range []struct{ id, name string }{{m.HomeTeamID, m.HomeTeamName}, {m.AwayTeamID, m.AwayTeamName}} {
		if players := facts.TopPlayers[team.id]; len(players) > 0 {
			fmt.Fprintf(&b, "Pemain kunci %s:\n", team.name)
			for _, p := range players {
				fmt.Fprintf(&b, "- %s (%s): %d gol, %d assist\n", p.Name, p.Position, p.Goals, p.Assists)
			}
		}
	}

	if len(facts.Events) > 0 {
		b.WriteString("Kejadian pertandingan:\n")
		for _, e := range facts.Events {
			fmt.Fprintf(&b, "- %s: %s %s %s %s\n", e.Minute, e.Type, e.Side, e.PlayerName, e.Detail)
		}
	}
	return strings.TrimSpace(b.String())
}

func renderTeamFacts(facts *TeamFacts) string {
	t := facts.Team
	var b strings.Builder
	fmt.Fprintf(&b, "TIM: %s (%s)\n", t.Name, t.ShortName)
	if t.FormLast5 != "" {
		fmt.Fprintf(&b, "Form 5 laga terakhir: %s\n", t.FormLast5)
	}
	if s := facts.Standing; s != nil {
		fmt.Fprintf(&b, "Klasemen: peringkat %d, %d poin dari %d laga (%d-%d-%d), %d gol memasukkan, %d kemasukan\n",
			s.Rank, s.Points, s.Played, s.Won, s.Drawn, s.Lost, s.GF, s.GA)
	}
	if len(facts.Recent) > 0 {
		b.WriteString("Laga terakhir:\n")
		for _, m := range facts.Recent {
			fmt.Fprintf(&b, "- %s: %s %d-%d %s\n", formatKickoff(m.KickoffAt), m.HomeTeamName, m.HomeScore, m.AwayScore, m.AwayTeamName)
		}
	}
	if len(facts.Upcoming) > 0 {
		b.WriteString("Laga berikutnya:\n")
		for _, m := range facts.Upcoming {
			fmt.Fprintf(&b, "- %s: %s vs %s\n", formatKickoff(m.KickoffAt), m.HomeTeamName, m.AwayTeamName)
		}
	}
	return strings.TrimSpace(b.String())
}

func renderMatchBriefs(matches []MatchBrief) string {
	var b strings.Builder
	for _, m := range matches {
		fmt.Fprintf(&b, "- %s: %s %d-%d %s (%s %s)\n",
			formatKickoff(m.KickoffAt), m.HomeTeamName, m.HomeScore, m.AwayScore, m.AwayTeamName, m.Status, m.Minute)
	}
	return strings.TrimSpace(b.String())
}

// sortedFavorites returns favorites ordered by team id for a deterministic merge.
func sortedFavorites(teams []FavoriteTeam) []FavoriteTeam {
	out := append([]FavoriteTeam(nil), teams...)
	sort.Slice(out, func(i, j int) bool { return out[i].TeamID < out[j].TeamID })
	return out
}

// minuteBucket rounds a match minute down to a 10-minute bucket.
func minuteBucket(minute string) int {
	trimmed := strings.TrimSpace(minute)
	switch strings.ToUpper(trimmed) {
	case "HT":
		return 45
	case "FT", "AET", "PEN":
		return 90
	}
	n := 0
	for _, r := range trimmed {
		if r < '0' || r > '9' {
			break
		}
		n = n*10 + int(r-'0')
	}
	return (n / 10) * 10
}
