package ai

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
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
	var recorded bool
	client.record = func(ok bool) { recorded = ok }
	if err := client.Stream(context.Background(), "sys", "user", func(token string) error {
		got += token
		return nil
	}); err != nil {
		t.Fatalf("stream: %v", err)
	}
	if !recorded {
		t.Fatal("stream success not recorded")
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

func TestOpenCodeGoHeaders(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/openai/v1/chat/completions" || r.Header.Get("x-opencode-session") == "" || r.UserAgent() != "Scoreboard/1.0 (football analytics)" {
			t.Error("missing OpenCode request metadata")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"s1","object":"chat.completion","model":"test","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`)
	}))
	defer srv.Close()
	cfg := config.Config{LLMBaseURL: srv.URL + "/openai/v1/", LLMModel: "test", LLMTimeout: 5 * time.Second}
	c := NewClient(cfg)
	if len(c.conversationOptions()) != 0 {
		t.Fatal("unrelated providers must not receive OpenCode headers")
	}
	cfg.LLMBaseURL = "https://opencode.ai/inference/go/openai/v1/"
	c.openCodeGo = NewClient(cfg).openCodeGo
	if got, err := c.Complete(context.Background(), "sys", "test"); err != nil || got != "ok" {
		t.Fatalf("reply %q err %v", got, err)
	}
}

func TestCompletionRecordsProviderOutcome(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":""}}]}`)
	}))
	defer srv.Close()
	client := NewClient(config.Config{LLMBaseURL: srv.URL, LLMModel: "test", LLMTimeout: 5 * time.Second})
	var outcomes []bool
	client.record = func(ok bool) { outcomes = append(outcomes, ok) }
	_, err := client.Complete(context.Background(), "sys", "test")
	if err == nil || len(outcomes) != 1 || outcomes[0] {
		t.Fatalf("empty reply must fail: %v", outcomes)
	}
}
