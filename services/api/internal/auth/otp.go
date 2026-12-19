package auth

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/evanhfw/scoreboard/services/api/internal/platform/httpx"
	"github.com/redis/go-redis/v9"
)

type EmailSender interface {
	SendOTP(context.Context, string, string) error
}
type brevoSender struct{ key, from string }

func (b brevoSender) SendOTP(ctx context.Context, email, code string) error {
	body, err := json.Marshal(map[string]any{
		"sender":      map[string]string{"name": "Scoreboard", "email": b.from},
		"to":          []map[string]string{{"email": email}},
		"subject":     "Your Scoreboard sign-in code",
		"textContent": "Your Scoreboard code is " + code + ". It expires in 5 minutes. Never share this code. If you didn't request it, ignore this email.",
	})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.brevo.com/v3/smtp/email", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("api-key", b.key)
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusCreated {
		return fmt.Errorf("brevo status %d", res.StatusCode)
	}
	return nil
}

// Reserve a send atomically. Limits apply per address, per peer and across the free plan.
var reserveOTP = redis.NewScript(`
if redis.call('exists',KEYS[2])==1 then return 0 end
local limits={5,30,300}
for i=3,5 do
 if tonumber(redis.call('get',KEYS[i]) or '0')>=limits[i-2] then return 0 end
end
for i=3,5 do
 if redis.call('incr',KEYS[i])==1 then redis.call('expire',KEYS[i],i==5 and 86400 or 3600) end
end
redis.call('set',KEYS[2],1,'EX',60)
redis.call('hset',KEYS[1],'digest',ARGV[1],'tries',5)
redis.call('expire',KEYS[1],300)
return 1`)

// A successful verification consumes the code in the same operation as the comparison.
var consumeOTP = redis.NewScript(`
local digest=redis.call('hget',KEYS[1],'digest')
if not digest then return 0 end
if digest==ARGV[1] then redis.call('del',KEYS[1]) return 1 end
if redis.call('hincrby',KEYS[1],'tries',-1)<=0 then redis.call('del',KEYS[1]) end
return 0`)

func (h *handlers) digest(value string) string {
	mac := hmac.New(sha256.New, []byte(h.deps.Config.SessionSecret))
	mac.Write([]byte("scoreboard-otp:" + value))
	return fmt.Sprintf("%x", mac.Sum(nil))
}

func (h *handlers) readOTP(w http.ResponseWriter, r *http.Request, verify bool) (string, string, bool) {
	var req struct {
		Email string `json:"email"`
		Code  string `json:"code"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2048)
	if !strings.EqualFold(strings.TrimSpace(strings.SplitN(r.Header.Get("Content-Type"), ";", 2)[0]), "application/json") || httpx.DecodeJSON(r, &req) != nil || !validEmail(normalizeEmail(req.Email)) || len(req.Email) > 254 || (verify && (len(req.Code) != 6 || strings.Trim(req.Code, "0123456789") != "")) {
		httpx.WriteError(w, 400, "invalid_input", "Check your email address and six-digit code.")
		return "", "", false
	}
	secret := h.deps.Config.SessionSecret
	if h.deps.Redis == nil || h.deps.Sender == nil || len(secret) < 32 || secret == "dev_session_secret_change_me_32b" || secret == "replace_with_32_byte_random_hex" {
		httpx.WriteError(w, 503, "otp_unavailable", "Email sign-in is unavailable. Try Google.")
		return "", "", false
	}
	return normalizeEmail(req.Email), req.Code, true
}

func (h *handlers) requestOTP(w http.ResponseWriter, r *http.Request) {
	email, _, ok := h.readOTP(w, r, false)
	if !ok {
		return
	}
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		h.serverError(w, "otp_random", err)
		return
	}
	code := fmt.Sprintf("%06d", n.Int64())
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	// The VPS override exposes only a loopback port behind Caddy.
	if h.deps.Config.TrustProxy {
		forwarded := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
		if ip := net.ParseIP(strings.TrimSpace(forwarded[len(forwarded)-1])); ip != nil {
			peer = ip.String()
		}
	}
	key := "otp:" + h.digest(email)
	digest := h.digest(email + "\x00" + code)
	keys := []string{key, key + ":cooldown", key + ":hour", "otp:peer:" + h.digest(peer), "otp:day"}
	allowed, err := reserveOTP.Run(r.Context(), h.deps.Redis, keys, digest).Int()
	if err != nil {
		h.serverError(w, "otp_store", err)
		return
	}
	if allowed == 0 {
		httpx.WriteError(w, 429, "otp_limit", "Too many requests. Try again later or use Google.")
		return
	}
	if err = h.deps.Sender.SendOTP(r.Context(), email, code); err != nil {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), time.Second)
		defer cancel()
		_ = consumeOTP.Run(ctx, h.deps.Redis, keys[:1], digest).Err()
		if h.deps.Logger != nil {
			h.deps.Logger.Warn("otp_delivery_failed", "err", err)
		}
		httpx.WriteError(w, 503, "otp_delivery", "Could not send your code. Try again in a minute.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handlers) verifyOTP(w http.ResponseWriter, r *http.Request) {
	email, code, ok := h.readOTP(w, r, true)
	if !ok {
		return
	}
	accepted, err := consumeOTP.Run(r.Context(), h.deps.Redis, []string{"otp:" + h.digest(email)}, h.digest(email+"\x00"+code)).Int()
	if err != nil {
		h.serverError(w, "otp_verify", err)
		return
	}
	if accepted != 1 {
		httpx.WriteError(w, 401, "invalid_otp", "Code invalid or expired. Check the latest email or request a new code.")
		return
	}
	user, isNew, err := h.emailUser(r.Context(), email, "")
	if err != nil {
		h.serverError(w, "otp_user", err)
		return
	}
	if err = h.startSession(w, r, user); err != nil {
		h.serverError(w, "create_session", err)
		return
	}
	httpx.WriteJSON(w, 200, authResponse{User: user, IsNewUser: isNew})
}
