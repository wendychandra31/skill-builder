import { expect, test } from "@playwright/test";

test("dashboard lists projects", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("list")).toBeVisible();
});
