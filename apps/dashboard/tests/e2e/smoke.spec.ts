import { expect, test } from "@playwright/test";

// Signed-out smoke checks against a real `next dev` server. They need no
// account and no Supabase project: playwright.config.ts points the client at a
// closed local port.

test("the public preview renders for a visitor with no account", async ({ page }) => {
  const response = await page.goto("/preview");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Preview/);
  await expect(
    page.getByRole("heading", { level: 1, name: /What.s inside Moonraker.s Analytics/ }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Preview sections" })).toBeVisible();
});

test("the dashboard sends a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/auth\?reason=session-expired$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
});
