package alerts

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/evanhfw/scoreboard/services/api/internal/auth"
)

func TestRoutesRequireVIP(t *testing.T) {
	r := chi.NewRouter()
	RegisterRoutes(r, auth.NewSessions(nil, nil), nil, nil, nil)
	srv := httptest.NewServer(r)
	defer srv.Close()

	cases := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/vip/wa-alerts"},
		{http.MethodPost, "/api/v1/vip/wa-alerts"},
		{http.MethodPost, "/api/v1/vip/wa-alerts/test"},
		{http.MethodPatch, "/api/v1/vip/wa-alerts/11111111-1111-1111-1111-111111111111"},
		{http.MethodDelete, "/api/v1/vip/wa-alerts/11111111-1111-1111-1111-111111111111"},
	}
	for _, tc := range cases {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			req, err := http.NewRequest(tc.method, srv.URL+tc.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = resp.Body.Close() }()
			if resp.StatusCode != http.StatusUnauthorized {
				t.Fatalf("status = %d, want 401", resp.StatusCode)
			}
		})
	}
}

func TestEngineRunStopsOnCancel(t *testing.T) {
	engine := NewEngine(nil, nil, nil, nil, nil)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		engine.Run(ctx)
		close(done)
	}()
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("engine did not stop on context cancellation")
	}
}
