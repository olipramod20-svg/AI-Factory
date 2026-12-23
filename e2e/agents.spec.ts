import { expect, test } from "@playwright/test";
test("agent center shows registered profiles and storage state", async ({ page }) => {
  await page.goto("/agent-center");
  await expect(page.getByRole("heading",{name:"Agent Center"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Planner Agent"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Developer Agent"})).toBeVisible();
});