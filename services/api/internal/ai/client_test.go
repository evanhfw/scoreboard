package ai

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pitchpulse/api/internal/platform/config"
)

func TestClientStreamParsesSSE(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		flusher, _ := w.(http.Flusher)
		chunks := []string{
			`{"id":"c1","object":"chat.completion.chunk","created":0,"model":"test-model","choices":[{"index":0,"delta":{"role":"assistant","content":"Persija"},"finish_reason":null}]}`,
			`{"id":"c1","object":"chat.completion.chunk","created":0,"model":"test-model","choices":[{"index":0,"delta":{"content":" menang"},"finish_reason":"stop"}]}`,
		}
		for _, chunk := range chunks {
			_, _ = io.WriteString(w, "data: "+chunk+"\n\n")
			if flusher != nil {
				flusher.Flush()
			}
		}
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
	}))
	defer srv.Close()

	client := NewClient(config.Config{
		LLMBaseURL: srv.URL,
		LLMModel:   "test-model",
		LLMTimeout: 5 * time.Second,
	})
	if client == nil {
		t.Fatal("client is nil")
	}

	var got string
	if err := client.Stream(context.Background(), "sys", "user", func(token string) error {
		got += token
		return nil
	}); err != nil {
		t.Fatalf("stream: %v", err)
	}
	if got != "Persija menang" {
		t.Fatalf("tokens = %q, want %q", got, "Persija menang")
	}
}

func TestNewClientDisabledWithoutBaseURL(t *testing.T) {
	if c := NewClient(config.Config{LLMModel: "m"}); c != nil {
		t.Fatal("expected nil client without base URL")
	}
}
