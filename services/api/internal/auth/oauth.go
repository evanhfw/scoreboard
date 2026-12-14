package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"golang.org/x/oauth2"
)

var errOAuthNotConfigured = errors.New("oauth provider not configured")

// Google's documented OAuth 2.0 endpoints. Spelled out to avoid the
// golang.org/x/oauth2/google package's cloud metadata dependency.
var googleEndpoint = oauth2.Endpoint{
	AuthURL:   "https://accounts.google.com/o/oauth2/auth",
	TokenURL:  "https://oauth2.googleapis.com/token",
	AuthStyle: oauth2.AuthStyleInParams,
}

type oauthProvider struct {
	config  oauth2.Config
	profile func(context.Context, *http.Client) (oauthProfile, error)
}

type oauthProfile struct {
	ID    string
	Email string
	Name  string
}

func (h *handlers) provider(name string) (*oauthProvider, error) {
	redirectURL := h.redirectURL(name)
	switch name {
	case "google":
		if h.deps.Config.GoogleClientID == "" || h.deps.Config.GoogleSecret == "" {
			return nil, errOAuthNotConfigured
		}
		return &oauthProvider{
			config: oauth2.Config{
				ClientID:     h.deps.Config.GoogleClientID,
				ClientSecret: h.deps.Config.GoogleSecret,
				RedirectURL:  redirectURL,
				Scopes:       []string{"openid", "email", "profile"},
				Endpoint:     googleEndpoint,
			},
			profile: fetchGoogleProfile,
		}, nil
	default:
		return nil, errOAuthNotConfigured
	}
}

func fetchGoogleProfile(ctx context.Context, client *http.Client) (oauthProfile, error) {
	var body struct {
		Verified     bool   `json:"email_verified"`
		HostedDomain string `json:"hd"`
		Sub          string `json:"sub"`
		Email        string `json:"email"`
		Name         string `json:"name"`
	}
	if err := getJSON(ctx, client, "https://www.googleapis.com/oauth2/v3/userinfo", &body); err != nil {
		return oauthProfile{}, err
	}
	body.Email = normalizeEmail(body.Email)
	if !body.Verified || !validEmail(body.Email) || (body.HostedDomain == "" && !strings.HasSuffix(body.Email, "@gmail.com")) {
		return oauthProfile{}, errors.New("email requires OTP")
	}
	if body.Sub == "" {
		return oauthProfile{}, errors.New("google userinfo missing sub")
	}
	return oauthProfile{ID: body.Sub, Email: body.Email, Name: body.Name}, nil
}

func getJSON(ctx context.Context, client *http.Client, url string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("oauth profile request failed: %s", res.Status)
	}
	return json.NewDecoder(res.Body).Decode(dst)
}
