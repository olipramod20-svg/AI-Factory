import { expect, test } from "@playwright/test";
test("model center shows reviewed catalog and filters", async ({ page }) => {
  await page.goto("/model-center");
  await expect(page.getByRole("heading", { name: "AI Model Center" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Provider directory" })).toBeVisible();
  await page.getByLabel("Search models").fill("INTELLECT");
  await expect(page.locator(".registry-models summary")).toHaveCount(1);
  await page.locator(".registry-models summary").click();
  await expect(page.getByText("Context / output")).toBeVisible();
  await page.getByLabel("Filter provider").selectOption("groq");
  await expect(page.getByText("No models match these filters.")).toBeVisible();
});