package config

import (
	"os"
	"strconv"
	"time"
)

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	TrustProxy         bool
	Port               string
	AppURL             string
	DatabaseURL        string
	RedisAddr          string
	SessionSecret      string
	CookieSecure       bool
	GoogleClientID     string
	GoogleSecret       string
	BrevoAPIKey        string
	EmailFrom          string
	LLMBaseURL         string
	LLMAPIKey          string
	LLMModel           string
	LLMTimeout         time.Duration
	CopilotLimitPub    int
	CopilotLimitVIP    int
	CopilotBurstPub    int
	CopilotBurstVIP    int
	CopilotLimitIP     int
	CopilotLimitGlobal int
	CopilotMaxTokPub   int
	CopilotMaxTokVIP   int
	WAHABaseURL        string
	WAHAAPIKey         string
	WAHASession        string
	PollLiveSec        int
	PollUpcomingSec    int
	PollIdleSec        int
	BroadcastsPath     string
	ESPNProxyURL       string
}

// Load reads environment variables with safe defaults for local development.
func Load() Config {
	return Config{
		TrustProxy:         getEnvBool("TRUST_PROXY", false),
		Port:               getEnv("PORT", "8080"),
		AppURL:             getEnv("APP_URL", "http://localhost"),
		DatabaseURL:        getEnv("DATABASE_URL", "postgres://pitchpulse:changeme_strong_pw@localhost:5432/pitchpulse?sslmode=disable"),
		RedisAddr:          getEnv("REDIS_ADDR", "localhost:6379"),
		SessionSecret:      getEnv("SESSION_SECRET", "dev_session_secret_change_me_32b"),
		CookieSecure:       getEnvBool("COOKIE_SECURE", false),
		GoogleClientID:     getEnv("GOOGLE_CLIENT_ID", ""),
		GoogleSecret:       getEnv("GOOGLE_CLIENT_SECRET", ""),
		BrevoAPIKey:        getEnv("BREVO_API_KEY", ""),
		EmailFrom:          getEnv("EMAIL_FROM", "no-reply@scoreboard.evanhfw.my.id"),
		LLMBaseURL:         getEnv("LLM_BASE_URL", ""),
		LLMAPIKey:          getEnv("LLM_API_KEY", ""),
		LLMModel:           getEnv("LLM_MODEL", "gpt-4o-mini"),
		LLMTimeout:         time.Duration(getEnvInt("LLM_TIMEOUT_SECONDS", 45)) * time.Second,
		CopilotLimitPub:    getEnvInt("AI_COPILOT_DAILY_LIMIT_PUBLIC", 10),
		CopilotLimitVIP:    getEnvInt("AI_COPILOT_DAILY_LIMIT_VIP", 50),
		CopilotBurstPub:    getEnvInt("AI_COPILOT_BURST_LIMIT_PUBLIC", 3),
		CopilotBurstVIP:    getEnvInt("AI_COPILOT_BURST_LIMIT_VIP", 10),
		CopilotLimitIP:     getEnvInt("AI_COPILOT_DAILY_LIMIT_IP", 25),
		CopilotLimitGlobal: getEnvInt("AI_COPILOT_DAILY_LIMIT_GLOBAL", 300),
		CopilotMaxTokPub:   getEnvInt("AI_COPILOT_MAX_TOKENS_PUBLIC", 250),
		CopilotMaxTokVIP:   getEnvInt("AI_COPILOT_MAX_TOKENS_VIP", 450),
		WAHABaseURL:        getEnv("WAHA_BASE_URL", ""),
		WAHAAPIKey:         getEnv("WAHA_API_KEY", ""),
		WAHASession:        getEnv("WAHA_SESSION", "default"),
		PollLiveSec:        getEnvInt("POLL_INTERVAL_LIVE_SEC", 20),
		PollUpcomingSec:    getEnvInt("POLL_INTERVAL_UPCOMING_SEC", 300),
		PollIdleSec:        getEnvInt("POLL_INTERVAL_IDLE_SEC", 1800),
		BroadcastsPath:     getEnv("BROADCASTS_CONFIG_PATH", "/app/config/broadcasts.json"),
		ESPNProxyURL:       getEnv("ESPN_PROXY_URL", ""),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	if v := os.Getenv(key); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return fallback
}
