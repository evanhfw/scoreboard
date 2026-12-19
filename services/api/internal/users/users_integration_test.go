//go:build integration

package users

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/authdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/db/usersdb"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/dbtest"
)

func TestIntegrationPersonalizationFavoritesAndPins(t *testing.T) {
	pool := dbtest.Pool(t)
	ctx := context.Background()
	fixture := dbtest.NewMatch(t, pool, time.Date(2026, 6, 15, 19, 30, 0, 0, time.UTC))

	q := usersdb.New(pool)
	user, err := authdb.New(pool).CreateUser(ctx, authdb.CreateUserParams{
		Email: "it-" + uuid.NewString() + "@example.test",
		Name:  "Personalization User",
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, user.ID); err != nil {
			t.Errorf("cleanup user: %v", err)
		}
	})

	if err := q.AddFavoriteTeams(ctx, usersdb.AddFavoriteTeamsParams{
		UserID:  user.ID,
		TeamIds: []string{fixture.HomeTeamID, fixture.AwayTeamID},
	}); err != nil {
		t.Fatalf("add favorite teams: %v", err)
	}

	favorites, err := q.ListFavoriteTeamIDs(ctx, user.ID)
	if err != nil {
		t.Fatalf("list favorite teams: %v", err)
	}
	if len(favorites) != 2 || favorites[0] == favorites[1] {
		t.Fatalf("unexpected favorite teams: %v", favorites)
	}
	got := map[string]bool{favorites[0]: true, favorites[1]: true}
	if !got[fixture.HomeTeamID] || !got[fixture.AwayTeamID] {
		t.Fatalf("favorite teams missing fixture teams: %v", favorites)
	}

	if err := q.PinMatch(ctx, usersdb.PinMatchParams{UserID: user.ID, MatchID: fixture.MatchID}); err != nil {
		t.Fatalf("pin match: %v", err)
	}
	pins, err := q.ListPinnedMatchIDs(ctx, user.ID)
	if err != nil {
		t.Fatalf("list pins: %v", err)
	}
	if len(pins) != 1 || pins[0] != fixture.MatchID {
		t.Fatalf("unexpected pins: %v", pins)
	}

	if err := q.UnpinMatch(ctx, usersdb.UnpinMatchParams{UserID: user.ID, MatchID: fixture.MatchID}); err != nil {
		t.Fatalf("unpin match: %v", err)
	}
	pins, err = q.ListPinnedMatchIDs(ctx, user.ID)
	if err != nil {
		t.Fatalf("list pins after unpin: %v", err)
	}
	if len(pins) != 0 {
		t.Fatalf("pins not removed: %v", pins)
	}
}
