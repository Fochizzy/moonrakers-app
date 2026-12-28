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
  await expect(page.getByRole("link", { name: "Open full app" }).first())
    .toBeInViewport();
});

test("the dashboard sends a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/");

  // A fresh browser has no session cookie, so this visitor never had a
  // session to expire.
  await expect(page).toHaveURL(/\/auth\?reason=sign-in-required$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(/Sign in to open/);
  await expect(page.getByText(/session expired/i)).toHaveCount(0);
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  const fullApp = page.getByRole("link", { name: "Open full app" });
  await expect(fullApp).toBeInViewport();
  await expect(fullApp).toHaveAttribute("href", "https://app.moonrakersapp.org/");
});

test("a reset link without a recovery session asks for a new link", async ({ page }) => {
  await page.goto("/auth/callback?type=recovery");

  await expect(page).toHaveURL(/\/auth\?reason=recovery-expired$/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/reset link has expired/);

  await page.goto("/auth/reset");

  await expect(page).toHaveURL(/\/auth\?reason=recovery-expired$/);
});
