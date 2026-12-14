package users

import "testing"

func TestRankTeamRecommendations_LiverpoolSuggestsRivals(t *testing.T) {
	pool := []teamCandidate{
		{ID: "liv", Name: "Liverpool", ShortName: "LIV", LeagueID: "eng.1"},
		{ID: "mun", Name: "Manchester United", ShortName: "MUN", LeagueID: "eng.1"},
		{ID: "ars", Name: "Arsenal", ShortName: "ARS", LeagueID: "eng.1"},
		{ID: "mci", Name: "Manchester City", ShortName: "MCI", LeagueID: "eng.1"},
		{ID: "che", Name: "Chelsea", ShortName: "CHE", LeagueID: "eng.1"},
		{ID: "rma", Name: "Real Madrid", ShortName: "RMA", LeagueID: "esp.1"},
		{ID: "persib", Name: "Persib Bandung", ShortName: "PSB", LeagueID: "idn.1"},
	}

	recs := rankTeamRecommendations(pool, []string{"liv"}, []string{"eng.1"}, 4)
	if len(recs) != 4 {
		t.Fatalf("expected 4 recommendations, got %d", len(recs))
	}
	if recs[0].TeamID != "mun" {
		t.Fatalf("expected Manchester United first for Liverpool, got %s (%s)", recs[0].TeamID, recs[0].Reason)
	}
	if recs[0].Reason != "North-West rival" {
		t.Fatalf("unexpected reason for MU: %q", recs[0].Reason)
	}
	for _, r := range recs {
		if r.TeamID == "liv" {
			t.Fatalf("selected team should never be recommended back")
		}
	}
}

func TestRankTeamRecommendations_FallbackToFollowedLeagues(t *testing.T) {
	pool := []teamCandidate{
		{ID: "rma", Name: "Real Madrid", ShortName: "RMA", LeagueID: "esp.1"},
		{ID: "bar", Name: "Barcelona", ShortName: "BAR", LeagueID: "esp.1"},
		{ID: "persib", Name: "Persib Bandung", ShortName: "PSB", LeagueID: "idn.1"},
	}

	recs := rankTeamRecommendations(pool, nil, []string{"esp.1"}, 5)
	if len(recs) != 2 {
		t.Fatalf("expected 2 league-matched recommendations, got %d", len(recs))
	}
	if recs[0].Reason != "From your leagues" {
		t.Fatalf("expected 'From your leagues' reason, got %q", recs[0].Reason)
	}
}

func TestSanitizeLeagueIDs(t *testing.T) {
	got := sanitizeLeagueIDs([]string{" ENG.1 ", "eng.1", "", "uefa.champions"})
	if len(got) != 2 || got[0] != "eng.1" || got[1] != "uefa.champions" {
		t.Fatalf("unexpected sanitized leagues: %+v", got)
	}
}
