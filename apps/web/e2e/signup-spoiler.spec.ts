import { expect, test } from "@playwright/test";

test("signup lands on matches and toggles spoiler-free", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/signup");
  await page.getByLabel("Nama Lengkap").fill("E2E User");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("e2e-password");
  await page.getByRole("button", { name: "Buat Akun Gratis" }).click();

  await expect(page).toHaveURL(/\/matches$/);
  await expect(page.getByRole("heading", { name: "Matchday Hub" })).toBeVisible();

  const spoiler = page.locator("button", { hasText: "Spoiler-Free" });
  const initial = (await spoiler.textContent()) ?? "";
  await page.keyboard.press("s");
  await expect(spoiler).toContainText(initial.includes("ON") ? "OFF" : "ON");
});
