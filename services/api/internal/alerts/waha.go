package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// WAHAClient talks to an external hosted WAHA instance.
type WAHAClient struct {
	baseURL string
	apiKey  string
	session string
	http    *http.Client
}

// NewWAHAClient builds a client. hc may be nil.
func NewWAHAClient(baseURL, apiKey, session string, hc *http.Client) *WAHAClient {
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	return &WAHAClient{
		baseURL: strings.TrimRight(baseURL, "/"),
		apiKey:  apiKey,
		session: session,
		http:    hc,
	}
}

// SendText sends one WhatsApp text message to a normalized E.164 phone.
func (c *WAHAClient) SendText(ctx context.Context, phone, text string) error {
	if c == nil || c.baseURL == "" {
		return errors.New("waha not configured")
	}
	body, err := json.Marshal(struct {
		Session string `json:"session"`
		ChatID  string `json:"chatId"`
		Text    string `json:"text"`
	}{Session: c.session, ChatID: phone + "@c.us", Text: text})
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/api/sendText", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.apiKey != "" {
		req.Header.Set("X-Api-Key", c.apiKey)
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("waha sendText: status %d: %s", resp.StatusCode, strings.TrimSpace(string(detail)))
	}
	return nil
}

// normalizePhone accepts E.164 with optional leading '+'; returns bare digits.
func normalizePhone(raw string) (string, error) {
	digits := strings.TrimPrefix(strings.TrimSpace(raw), "+")
	if len(digits) < 7 || len(digits) > 15 {
		return "", errors.New("phone must be 7-15 digits in E.164 format")
	}
	for _, r := range digits {
		if r < '0' || r > '9' {
			return "", errors.New("phone must contain only digits, optionally prefixed with +")
		}
	}
	return digits, nil
}
