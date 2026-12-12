package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/github"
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
	case "github":
		if h.deps.Config.GitHubClientID == "" || h.deps.Config.GitHubSecret == "" {
			return nil, errOAuthNotConfigured
		}
		return &oauthProvider{
			config: oauth2.Config{
				ClientID:     h.deps.Config.GitHubClientID,
				ClientSecret: h.deps.Config.GitHubSecret,
				RedirectURL:  redirectURL,
				Scopes:       []string{"read:user", "user:email"},
				Endpoint:     github.Endpoint,
			},
			profile: fetchGitHubProfile,
		}, nil
	default:
		return nil, errOAuthNotConfigured
	}
}

func fetchGoogleProfile(ctx context.Context, client *http.Client) (oauthProfile, error) {
	var body struct {
		Sub   string `json:"sub"`
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	if err := getJSON(ctx, client, "https://www.googleapis.com/oauth2/v3/userinfo", &body); err != nil {
		return oauthProfile{}, err
	}
	if body.Sub == "" {
		return oauthProfile{}, errors.New("google userinfo missing sub")
	}
	return oauthProfile{ID: body.Sub, Email: body.Email, Name: body.Name}, nil
}

func fetchGitHubProfile(ctx context.Context, client *http.Client) (oauthProfile, error) {
	var user struct {
		ID    int64  `json:"id"`
		Login string `json:"login"`
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	if err := getJSON(ctx, client, "https://api.github.com/user", &user); err != nil {
		return oauthProfile{}, err
	}
	if user.ID == 0 {
		return oauthProfile{}, errors.New("github user missing id")
	}
	profile := oauthProfile{
		ID:    fmt.Sprintf("%d", user.ID),
		Email: user.Email,
		Name:  user.Name,
	}
	if profile.Name == "" {
		profile.Name = user.Login
	}
	if profile.Email == "" {
		var emails []struct {
			Email    string `json:"email"`
			Primary  bool   `json:"primary"`
			Verified bool   `json:"verified"`
		}
		if err := getJSON(ctx, client, "https://api.github.com/user/emails", &emails); err == nil {
			for _, e := range emails {
				if e.Primary && e.Verified {
					profile.Email = e.Email
					break
				}
			}
		}
	}
	if profile.Email == "" {
		profile.Email = fmt.Sprintf("%d+%s@users.noreply.github.com", user.ID, user.Login)
	}
	return profile, nil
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
