import { expect, test } from "@playwright/test";

test("signup lands on matches and toggles spoiler-free", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  const user = { email, name: "E2E User", role: "PUBLIC" };
  let verified = false;
  await page.route("**/api/v1/auth/**", (route) => {
    const req = route.request();
    if (req.url().endsWith("/otp/request")) {
      expect(req.postDataJSON()).toEqual({ email });
      return route.fulfill({ status: 204 });
    }
    if (req.url().endsWith("/otp/verify")) {
      expect(req.postDataJSON()).toEqual({ email, code: "012345" });
      verified = true;
    }
    return verified ? route.fulfill({ json: { user } }) : route.fulfill({ status: 401, json: {} });
  });
  await page.goto("/signup");
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute(
    "href",
    "/api/v1/auth/oauth/google",
  );
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send email code" }).click();
  await page.getByLabel("Verification code").fill("012345");
  await page.getByRole("button", { name: "Verify and continue" }).click();

  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole("heading", { name: "Welcome, E2E" })).toBeVisible();

  const spoiler = page.locator("button", { hasText: "Spoiler-Free" });
  const initial = (await spoiler.textContent()) ?? "";
  await page.keyboard.press("s");
  await expect(spoiler).toContainText(initial.includes("ON") ? "OFF" : "ON");
});

test("onboarding saves real team IDs, preserves favorites and retries a failed league save", async ({ page }) => {
  let attempts = 0;
  let favorites = ["100"];
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill({ json: { user: { email: "e2e@example.com", name: "E2E User", role: "PUBLIC" } } });
    }
    if (path.endsWith("/teams/recommendations")) {
      return route.fulfill({ json: { recommendations: [
        { team_id: "364", name: "Liverpool", short_name: "LIV", league_id: "eng.1" },
      ] } });
    }
    if (path.endsWith("/me/favorites")) {
      if (req.method() === "PUT") favorites = req.postDataJSON().team_ids;
      return route.fulfill({ json: { team_ids: favorites } });
    }
    if (path.endsWith("/me/leagues") && req.method() === "PUT") {
      attempts++;
      if (attempts === 1) return route.fulfill({ status: 500, json: {} });
      return route.fulfill({ json: req.postDataJSON() });
    }
    return route.fulfill({ status: 401, json: {} });
  });
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Next: Pick teams" }).click();
  await page.getByRole("button", { name: /Liverpool/ }).click();
  const finish = page.getByRole("button", { name: "Finish (1 club)" });
  await finish.click();
  await expect(page.getByText("Could not save your preferences. Please try again.")).toBeVisible();
  await finish.click();
  await expect(page).toHaveURL(/\/matches$/);
  expect(favorites).toEqual(["100", "364"]);
});

test("onboarding redirects unauthenticated visitors to sign in", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/signin$/);
});

test("onboarding shows Top 12, expands +8, searches full catalog, and clears without fallback", async ({ page }) => {
  let savedLeagues: string[] | null = null;
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill({ json: { user: { email: "e2e@example.com", name: "E2E User", role: "PUBLIC" } } });
    }
    if (path.endsWith("/leagues") && req.method() === "GET") {
      return route.fulfill({
        json: {
          leagues: [
            { id: "eng.1", name: "Premier League" },
            { id: "sco.1", name: "Scottish Premiership" },
          ],
        },
      });
    }
    if (path.endsWith("/me/leagues") && req.method() === "PUT") {
      savedLeagues = req.postDataJSON().league_ids;
      return route.fulfill({ json: { league_ids: savedLeagues } });
    }
    return route.fulfill({ status: 401, json: {} });
  });

  await page.goto("/onboarding");
  await expect(page.getByRole("button", { name: /Premier League/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /UEFA Champions League/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Major League Soccer/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Liga Portugal/ })).toHaveCount(0);
  await expect(page.getByText("eng.1")).toHaveCount(0);

  await page.getByRole("button", { name: "Show 8 more" }).click();
  await expect(page.getByRole("button", { name: /Liga Portugal/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Brazilian Serie A/ })).toBeVisible();

  await page.getByLabel("Search competitions").fill("Scottish");
  const scottish = page.getByRole("button", { name: /Scottish Premiership/ });
  await expect(scottish).toBeVisible();
  await scottish.click();
  await expect(scottish).toHaveAttribute("aria-pressed", "true");

  await page.getByLabel("Search competitions").fill("");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/matches$/);
  expect(savedLeagues).toEqual([]);
});

test("sidebar Follow league dialog toggles leagues with full names", async ({ page }) => {
  let followedLeagues = ["eng.1"];
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill({ json: { user: { id: "u1", email: "u@example.com", name: "User", role: "PUBLIC", spoiler_free_default: false } } });
    }
    if (path.endsWith("/me/favorites")) {
      return route.fulfill({ json: { team_ids: [] } });
    }
    if (path.endsWith("/me/leagues")) {
      if (req.method() === "PUT") followedLeagues = req.postDataJSON().league_ids;
      return route.fulfill({ json: { league_ids: followedLeagues } });
    }
    if (path.endsWith("/leagues")) {
      return route.fulfill({ json: { leagues: [{ id: "eng.1", name: "Premier League" }, { id: "ger.1", name: "Bundesliga" }] } });
    }
    if (path.endsWith("/matches") || path.endsWith("/matches/featured")) {
      return route.fulfill({ json: { matches: [] } });
    }
    return route.fulfill({ json: {} });
  });

  await page.goto("/matches");
  await page.getByRole("button", { name: "Follow league" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Find a league").fill("Bundesliga");
  const bundesligaBtn = dialog.getByRole("button", { name: /Bundesliga/ });
  await bundesligaBtn.click();
  await expect(bundesligaBtn).toHaveAttribute("aria-pressed", "true");
  expect(followedLeagues).toContain("ger.1");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: /Bundesliga/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Unfollow Bundesliga" }).click();
  expect(followedLeagues).not.toContain("ger.1");
});

test("LeagueView uses grouped searchable picker without leaking raw slugs", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/leagues")) {
      return route.fulfill({
        json: {
          leagues: [
            { id: "eng.1", name: "Premier League" },
            { id: "ger.1", name: "Bundesliga" },
            { id: "sco.1", name: "Scottish Premiership" },
          ],
        },
      });
    }
    if (path.includes("/standings")) {
      const leagueId = path.split("/").slice(-2)[0];
      const names: Record<string, string> = {
        "eng.1": "Premier League",
        "ger.1": "Bundesliga",
        "sco.1": "Scottish Premiership",
      };
      return route.fulfill({
        json: {
          league: { id: leagueId, name: names[leagueId] ?? "Competition" },
          season: "2026/27",
          rows: [],
        },
      });
    }
    if (path.includes("/leaders")) {
      return route.fulfill({ json: { scorers: [], assists: [] } });
    }
    if (path.endsWith("/me/leagues")) {
      return route.fulfill({ json: { league_ids: ["eng.1"] } });
    }
    return route.fulfill({ status: 401, json: {} });
  });

  await page.goto("/leagues/eng.1");
  await expect(page.getByText("eng.1")).toHaveCount(0);

  await page.getByRole("button", { name: "All competitions" }).click();
  const picker = page.locator("[data-slot='popover-content']");
  await expect(picker.getByText("Following", { exact: true })).toBeVisible();
  await expect(picker.getByText("Popular", { exact: true })).toBeVisible();

  await page.getByLabel("Search competitions").fill("Scottish");
  await page.getByRole("button", { name: /Scottish Premiership/ }).click();

  await expect(page).toHaveURL(/\/leagues\/sco\.1$/);
  await expect(page.getByText("Scottish Premiership").first()).toBeVisible();
  await expect(page.getByText("sco.1")).toHaveCount(0);
});
