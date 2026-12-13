package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// DeliveryError classifies a WAHA send failure for retry/outbox decisions.
type DeliveryError struct {
	StatusCode int
	Transient  bool
	Ambiguous  bool
	Err        error
}

func (e *DeliveryError) Error() string {
	if e.Err != nil {
		return e.Err.Error()
	}
	return fmt.Sprintf("waha delivery error (status=%d)", e.StatusCode)
}

func (e *DeliveryError) Unwrap() error { return e.Err }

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
	return c.SendTextWithIdempotency(ctx, phone, text, "")
}

// SendTextWithIdempotency sends one WhatsApp text message with an optional Idempotency-Key header.
func (c *WAHAClient) SendTextWithIdempotency(ctx context.Context, phone, text, idempotencyKey string) error {
	if c == nil || c.baseURL == "" {
		return &DeliveryError{Transient: false, Err: errors.New("waha not configured")}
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
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}

	resp, err := c.http.Do(req)
	if err != nil {
		if isTimeoutErr(err) {
			return &DeliveryError{Ambiguous: true, Err: err}
		}
		return &DeliveryError{Transient: true, Err: err}
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		err := fmt.Errorf("waha sendText: status %d: %s", resp.StatusCode, strings.TrimSpace(string(detail)))
		transient := resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests
		return &DeliveryError{StatusCode: resp.StatusCode, Transient: transient, Err: err}
	}
	return nil
}

func isTimeoutErr(err error) bool {
	if errors.Is(err, context.DeadlineExceeded) {
		return true
	}
	var netErr net.Error
	return errors.As(err, &netErr) && netErr.Timeout()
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
