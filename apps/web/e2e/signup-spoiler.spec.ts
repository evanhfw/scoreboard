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
