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
