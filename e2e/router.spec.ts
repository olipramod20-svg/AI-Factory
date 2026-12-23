import { expect, test } from "@playwright/test";
test("router preview explains unavailable candidates", async ({ page }) => {
  await page.goto("/router");
  await expect(page.getByRole("heading", { name:"AI Router" })).toBeVisible();
  await page.getByLabel("Task", { exact:true }).fill("Build a React website");
  await page.getByRole("button", { name:"Preview selection" }).click();
  await expect(page.getByText("Classification · coding")).toBeVisible();
  await expect(page.getByText("Provider is not connected", { exact:false })).toBeVisible();
});