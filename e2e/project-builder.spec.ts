import { expect, test } from "@playwright/test";
test("project builder opens with natural language creation", async ({ page }) => {
  await page.goto("/project-builder");
  await expect(page.getByRole("heading",{name:"Project Builder."})).toBeVisible();
  await expect(page.getByLabel("Describe your project")).toBeVisible();
  await expect(page.getByRole("button",{name:"Create project"})).toBeVisible();
});