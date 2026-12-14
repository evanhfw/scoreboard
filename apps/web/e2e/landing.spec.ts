import { expect, test } from "@playwright/test";

test("match replay can be paused and resumed", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Scoreboard/);
  await page.getByRole("button", { name: "Pause replay" }).click();
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(page.getByRole("button", { name: "Pause replay" })).toBeVisible();
});

test("mobile demo works with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Try demo" }).click();
  await page.getByRole("button", { name: "68' Recap" }).click();
  await expect(page.getByText("What changed after half-time?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause replay" })).toHaveCount(0);
  await page.getByRole("button", { name: "90+4' FT" }).click();
  await expect(page.getByText("Score hidden")).toBeVisible();
  await page.getByRole("button", { name: "Show score" }).click();
  await expect(page.getByText("Arsenal win at home")).toBeVisible();
  await page.getByRole("button", { name: /Which side created/ }).click();
  await expect(page.getByText(/Arsenal recorded 13/)).toBeVisible();
  await page.getByText("Is Scoreboard free?").click();
  await expect(page.getByText(/You can create an account for free/)).toBeVisible();
});

for (const [timezoneId, day, time] of [
  ["Asia/Jakarta", "14 Dec", "02:45"],
  ["America/New_York", "13 Dec", "14:45"],
]) {
  test(`demo kick-off follows ${timezoneId}`, async ({ browser }) => {
    const page = await browser.newPage({ timezoneId });
    await page.goto("/");
    const kickoff = page.locator("#chapter-0 time");
    await expect(kickoff).toContainText(day);
    await expect(kickoff).toContainText(time);
    await page.close();
  });
}

test("fixture feed requests the device day and renders local kick-off", async ({ browser }) => {
  const page = await browser.newPage({ timezoneId: "America/Los_Angeles" });
  await page.clock.setFixedTime(new Date("2026-12-14T02:00:00Z"));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/v1/matches") return route.fulfill({ status: 401, json: {} });
    const matches = url.searchParams.get("date") === "2026-12-13" &&
      url.searchParams.get("tz") === "America/Los_Angeles" ? [{
        id: "demo", status: "UPCOMING", kickoff_at: "2026-12-14T03:15:00Z",
        league_id: "eng.1", home_team: { name: "Arsenal" }, away_team: { name: "Liverpool" },
      }] : [];
    return route.fulfill({ json: { matches } });
  });
  await page.goto("/matches");
  await expect(page.getByText("19:15", { exact: true }).first()).toBeVisible();
  await page.close();
});

for (const width of [390, 665, 1280]) {
  test(`scrolling drives the sticky match in both directions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 753 });
    await page.goto("/");
    await page.getByRole("link", { name: "Try demo" }).click();
    const pitch = page.locator("[data-story-pitch]");
    const active = pitch.locator('[aria-current="step"]');
    await expect(pitch).toBeInViewport();
    for (const index of [0, 1, 2, 3, 2, 1, 0]) {
      const card = page.locator(`#chapter-${index}`);
      await card.evaluate((el) => {
        const panel = document.querySelector<HTMLElement>("[data-story-pitch]")!;
        const offset = window.innerWidth < 1024 ? panel.offsetHeight + 88 : 150;
        window.scrollBy({ top: el.getBoundingClientRect().top - offset, behavior: "instant" });
      });
      await expect(active).toHaveText(["00' Start", "34' Live", "68' Recap", "90+4' FT"][index]);
      await expect(pitch).toBeInViewport({ ratio: 0.95 });
    }
  });
}
