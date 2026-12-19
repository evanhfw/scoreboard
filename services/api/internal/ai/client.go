package ai

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/openai/openai-go/v3"
	"github.com/openai/openai-go/v3/option"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/config"
)

// ErrUnavailable means the LLM endpoint is not configured.
var ErrUnavailable = errors.New("ai_unavailable")

// Client is a thin wrapper over the OpenAI-compatible chat completions API.
type Client struct {
	record     func(bool)
	api        openai.Client
	model      string
	openCodeGo bool
}

// NewClient builds a client for the configured OpenAI-compatible endpoint.
// It returns nil when LLMBaseURL is empty so callers can answer 503 without
// crashing at startup.
func NewClient(cfg config.Config) *Client {
	if cfg.LLMBaseURL == "" || cfg.LLMModel == "" {
		return nil
	}
	return &Client{
		api: openai.NewClient(
			option.WithBaseURL(cfg.LLMBaseURL),
			option.WithAPIKey(cfg.LLMAPIKey),
			option.WithRequestTimeout(cfg.LLMTimeout),
		),
		model:      cfg.LLMModel,
		openCodeGo: strings.TrimRight(cfg.LLMBaseURL, "/") == "https://opencode.ai/inference/go/openai/v1",
	}
}

// Each summary or single-turn Copilot request starts a separate conversation.
// Build options once per call so SDK retries keep the same session.
func (c *Client) conversationOptions() []option.RequestOption {
	if !c.openCodeGo {
		return nil
	}
	return []option.RequestOption{
		option.WithHeader("User-Agent", "Scoreboard/1.0 (football analytics)"),
		option.WithHeader("x-opencode-session", "ses_"+uuid.NewString()),
	}
}

// Complete runs a single non-streaming completion and returns the message text.
func (c *Client) Complete(ctx context.Context, system, user string) (string, error) {
	if c == nil {
		return "", ErrUnavailable
	}
	success := false
	defer func() {
		if c.record != nil && ctx.Err() != context.Canceled {
			c.record(success)
		}
	}()
	res, err := c.api.Chat.Completions.New(ctx, openai.ChatCompletionNewParams{
		Model: c.model,
		Messages: []openai.ChatCompletionMessageParamUnion{
			openai.SystemMessage(system),
			openai.UserMessage(user),
		},
	}, c.conversationOptions()...)
	if err != nil {
		return "", err
	}
	if len(res.Choices) == 0 {
		return "", errors.New("llm returned no choices")
	}
	content := res.Choices[0].Message.Content
	if strings.TrimSpace(content) == "" {
		return "", errors.New("empty completion")
	}
	success = true
	return content, nil
}

// Stream runs a streaming completion and calls onToken for every text delta.
func (c *Client) Stream(ctx context.Context, system, user string, onToken func(string) error) error {
	return c.StreamWithLimit(ctx, system, user, 0, onToken)
}

// StreamWithLimit runs a streaming completion with an optional max token cap.
func (c *Client) StreamWithLimit(ctx context.Context, system, user string, maxTokens int64, onToken func(string) error) error {
	if c == nil {
		return ErrUnavailable
	}
	params := openai.ChatCompletionNewParams{
		Model: c.model,
		Messages: []openai.ChatCompletionMessageParamUnion{
			openai.SystemMessage(system),
			openai.UserMessage(user),
		},
	}
	if maxTokens > 0 {
		params.MaxCompletionTokens = openai.Int(maxTokens)
	}
	stream := c.api.Chat.Completions.NewStreaming(ctx, params, c.conversationOptions()...)
	defer func() { _ = stream.Close() }()
	received := false
	for stream.Next() {
		chunk := stream.Current()
		if len(chunk.Choices) == 0 {
			continue
		}
		if token := chunk.Choices[0].Delta.Content; token != "" {
			received = received || strings.TrimSpace(token) != ""
			if err := onToken(token); err != nil {
				return err
			}
		}
	}
	err := stream.Err()
	if err == nil && !received {
		err = errors.New("empty completion stream")
	}
	if c.record != nil && ctx.Err() != context.Canceled {
		c.record(err == nil)
	}
	return err
}

// extractContent turns an LLM reply into plain content. It strips markdown code
// fences, extracts the first balanced JSON object, and falls back to the raw
// text when no usable object is present.
func extractContent(raw string) string {
	text := stripFences(strings.TrimSpace(raw))
	if strings.HasPrefix(text, "\"") {
		var quoted string
		if json.Unmarshal([]byte(text), &quoted) == nil && strings.TrimSpace(quoted) != "" {
			return strings.TrimSpace(quoted)
		}
	}
	if obj, ok := firstJSONObject(text); ok {
		var fields map[string]any
		if json.Unmarshal([]byte(obj), &fields) == nil {
			for _, key := range []string{"content", "summary", "text", "message"} {
				if v, ok := fields[key].(string); ok && strings.TrimSpace(v) != "" {
					return strings.TrimSpace(v)
				}
			}
			for k, v := range fields {
				if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
					switch strings.ToLower(k) {
					case "content", "summary", "text", "message", "answer":
						return strings.TrimSpace(s)
					}
				}
			}
		}
	}
	return text
}

func stripFences(text string) string {
	if !strings.HasPrefix(text, "```") {
		return text
	}
	text = strings.TrimPrefix(text, "```")
	if nl := strings.IndexByte(text, '\n'); nl >= 0 {
		text = text[nl+1:]
	}
	text = strings.TrimSuffix(strings.TrimSpace(text), "```")
	return strings.TrimSpace(text)
}

// firstJSONObject returns the first balanced {...} substring, ignoring braces
// inside JSON strings.
func firstJSONObject(text string) (string, bool) {
	start := strings.IndexByte(text, '{')
	if start < 0 {
		return "", false
	}
	depth := 0
	inString := false
	escaped := false
	for i := start; i < len(text); i++ {
		ch := text[i]
		if inString {
			switch {
			case escaped:
				escaped = false
			case ch == '\\':
				escaped = true
			case ch == '"':
				inString = false
			}
			continue
		}
		switch ch {
		case '"':
			inString = true
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return text[start : i+1], true
			}
		}
	}
	return "", false
}
