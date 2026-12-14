package analytics

import "testing"

func TestDifficultyFor(t *testing.T) {
	cases := []struct {
		rank, total, want int
	}{
		{1, 20, 5},
		{2, 20, 4},
		{6, 20, 3},
		{10, 20, 2},
		{14, 20, 1},
		{20, 20, 1},
		{0, 20, 3},
		{1, 0, 3},
	}
	for _, tc := range cases {
		if got := difficultyFor(tc.rank, tc.total); got != tc.want {
			t.Fatalf("difficultyFor(%d,%d) = %d, want %d", tc.rank, tc.total, got, tc.want)
		}
	}
}

func TestPer90(t *testing.T) {
	if got := per90(9, 1710); got != 0.47 {
		t.Fatalf("per90(9,1710) = %v", got)
	}
	if got := per90(3, 0); got != 0 {
		t.Fatalf("per90 with no minutes = %v", got)
	}
}

func TestParseStats(t *testing.T) {
	stats := parseStats([]byte(`{"goals":9,"minutes":"1710","bad":"x","nested":{"a":1}}`))
	if stats["goals"] != 9 || stats["minutes"] != 1710 {
		t.Fatalf("stats = %+v", stats)
	}
	if _, ok := stats["bad"]; ok {
		t.Fatalf("non-numeric stat should be dropped: %+v", stats)
	}
}

func TestPlayerMetricsMissingAndZero(t *testing.T) {
	stats := map[string]float64{"totalGoals": 0, "goalAssists": 6, "totalShots": 14, "shots": 14, "shotsOnTarget": 3, "appearances": 14}
	radar, rates := playerMetrics(stats)
	if len(rates) != 0 || len(radar) != 5 || radar[2].Value != 14 {
		t.Fatalf("%v %v", radar, rates)
	}
	stats["minutesPlayed"] = 900
	_, rates = playerMetrics(stats)
	if goals, ok := rates["goals"]; !ok || goals != 0 || rates["assists"] != 0.6 || len(rates) != 4 {
		t.Fatal(rates)
	}
}
