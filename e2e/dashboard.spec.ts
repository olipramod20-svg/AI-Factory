import { expect, test } from "@playwright/test";
test("dashboard, prompt and navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome to AI Factory." })).toBeVisible();
  await page.getByRole("button", { name: "Generate project" }).click();
  await expect(page.getByRole("status")).toContainText("12 characters");
  await page.getByLabel("Project prompt").fill("Build a collaborative project planning website.");
  await page.getByRole("button", { name: "Generate project" }).click();
  await expect(page.getByRole("heading", { name: "Project Builder." })).toBeVisible();
  await expect(page.getByLabel("Describe your project")).toHaveValue("Build a collaborative project planning website.");
  await page.getByRole("link", { name: "Game Studio" }).click();
  await expect(page.getByRole("heading", { name: "In development" })).toBeVisible();
});
test("mobile navigation and appearance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Light" }).click();
  await expect(page.locator(".app-shell")).toHaveClass(/light/);
});
