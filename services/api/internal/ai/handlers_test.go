package ai

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/auth"
	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
)

func newTestRouter() chi.Router {
	r := chi.NewRouter()
	RegisterRoutes(r, Deps{Config: config.Config{}})
	return r
}

func TestRoutesReturn503WithoutLLM(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/matches/m1/preview", nil)
	req = req.WithContext(auth.WithUser(req.Context(), &auth.User{ID: "u1"}))
	rec := httptest.NewRecorder()
	newTestRouter().ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), "ai_unavailable") {
		t.Fatalf("body = %s", rec.Body.String())
	}
}

func TestMatchAIRoutesRequireAuth(t *testing.T) {
	router := newTestRouter()
	paths := []string{
		"/api/v1/ai/matches/m1/preview",
		"/api/v1/ai/matches/m1/catchup",
		"/api/v1/ai/matches/m1/recap",
	}
	for _, path := range paths {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s status = %d, want 401", path, rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "unauthorized") {
			t.Fatalf("%s body = %s, want unauthorized", path, rec.Body.String())
		}
	}
}

func TestDailyBriefRequiresAuth(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/daily-brief", nil)
	rec := httptest.NewRecorder()
	newTestRouter().ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}

func TestCopilotValidation(t *testing.T) {
	router := newTestRouter()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/ai/copilot/stream", strings.NewReader("{bad"))
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("bad body status = %d, want 400", rec.Code)
	}

	req = httptest.NewRequest(http.MethodPost, "/api/v1/ai/copilot/stream", strings.NewReader(`{"query":"siapa juara?"}`))
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated status = %d, want 401", rec.Code)
	}
}
