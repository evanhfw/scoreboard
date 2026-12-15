import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const matches = Array.from({ length: 5 }, (_, i) => ({
    id: "test-" + i,
    league_id: "eng.1",
    league: { name: "Premier League" },
    status: i === 4 ? "FINISHED" : "LIVE",
    minute: "34'",
    kickoff_at: new Date().toISOString(),
    home_score: 1,
    away_score: 0,
    home_team_id: "ars",
    away_team_id: "liv",
    home_team: { name: "Arsenal" },
    away_team: { name: "Liverpool" },
  }));
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/matches")
      return route.fulfill({
        json: {
          matches: matches.filter(
            (m) => !url.searchParams.has("status") || m.status === url.searchParams.get("status"),
          ),
        },
      });
    const match = matches.find((m) => url.pathname === "/api/v1/matches/" + m.id);
    if (match) return route.fulfill({ json: { match, events: [], meetings: [] } });
    return route.fulfill({ status: 401, json: {} });
  });
});

test("fixture preferences survive reload and finished scores can be hidden", async ({ page }) => {
  await page.goto("/matches");
  const rows = page.locator("section").filter({ has: page.getByLabel("Unfollow Premier League") });
  await rows.getByRole("button", { name: "Pin match" }).first().click();
  const settings = page.getByRole("button", { name: "Account and settings" });
  await settings.click();
  const compact = page.getByRole("checkbox", { name: "Compact fixtures" });
  await compact.check();
  await page.reload();
  await settings.click();
  await expect(compact).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(rows.getByLabel("Unpin")).toHaveCount(1);
  await page.getByRole("button", { name: "Spoiler-Free" }).press("s");
  await expect(rows.getByLabel("Score hidden")).toHaveCount(1);
  await page.getByRole("button", { name: "Pinned 1" }).click();
  await expect(rows.getByLabel("Match options")).toHaveCount(1);
});
test("mobile fixture opens quick view without leaving matchday", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/matches");
  await page.locator('main a[href="/matches/test-0"]:visible').first().click();
  await expect(page.getByRole("dialog", { name: "Match preview" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole("navigation", { name: "Bottom navigation" })).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});
test("wall follows a live goal and restores the selected layout after focus", async ({ page }) => {
  await page.addInitScript(() => {
    window.EventSource = class extends EventTarget {
      constructor() {
        super();
        window.addEventListener("test-score", () =>
          this.dispatchEvent(
            new MessageEvent("state", {
              data: JSON.stringify({
                match_id: "test-0",
                home_score: 2,
                away_score: 0,
                minute: "36'",
                status: "LIVE",
              }),
            }),
          ),
        );
      }
      close() {}
    } as unknown as typeof EventSource;
  });
  await page.goto("/live-wall");
  const tiles = page.locator("article");
  await expect(tiles).toHaveCount(4);
  await page.getByLabel("Show 2 matches").click();
  await expect(tiles).toHaveCount(2);
  await page.getByLabel("Focus match").first().click();
  await expect(tiles).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("test-score")));
  await expect(tiles).toContainText("36'");
  await expect(tiles).toContainText("Goal · Score updated");
  await page.keyboard.press("Escape");
  await expect(tiles).toHaveCount(2);
});

test("upcoming match offers Google Calendar and ICS", async ({ page }) => {
  await page.route("**/api/v1/matches/future", (route) => route.fulfill({
    json: { match: {
      id: "future", status: "UPCOMING", league_id: "eng.1",
      kickoff_at: "2030-01-02T01:30:00+07:00", stadium: "A & B",
      home_team: { name: "Arsenal" }, away_team: { name: "Liverpool" },
    }, events: [], meetings: [] },
  }));
  await page.goto("/matches/future");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  const google = page.getByRole("link", { name: "Google Calendar" });
  const url = new URL((await google.getAttribute("href"))!);
  expect(url.origin).toBe("https://calendar.google.com");
  expect(url.searchParams.get("text")).toBe("Arsenal vs Liverpool");
  expect(url.searchParams.get("dates")).toBe("20300101T183000Z/20300101T203000Z");
  expect(url.searchParams.get("location")).toBe("A & B");
  expect(url.searchParams.get("details")).toContain(page.url());
  await expect(page.getByText("Download .ics")).toHaveAttribute("href", "/api/v1/matches/future/ics");
});

test("AI slot shows sign-in link on 401 unauthorized error", async ({ page }) => {
  await page.goto("/matches/test-0");
  await page.getByRole("button", { name: "Catch Me Up" }).click();
  await expect(page.getByText("Sign in to view AI match summaries.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});
