import { expect, test } from "./fixtures";
import { createE2eApi } from "./api";

test("runs a SQL query from the development tools page", async ({ page }) => {
  await page.goto("/tools/");

  await expect(page.getByRole("heading", { name: "Database Tools" })).toBeVisible();
  await expect(page.getByLabel("Navigation").getByRole("button", { name: "Inbox" })).toBeVisible();
  await expect(page.getByLabel("Navigation").getByRole("link", { name: "Tools" })).toHaveClass(/active/);
  await expect(page.getByLabel("Navigation").getByRole("link", { name: "Export" })).toHaveAttribute(
    "href",
    "/export",
  );
  await expect(page.getByLabel("Navigation").getByRole("button", { name: /Export all/ })).toHaveCount(0);
  await page.getByLabel("PostgreSQL query").fill("SELECT 1 AS value;");
  await page.getByRole("button", { name: "Run query" }).click();

  await expect(page.getByText('"value": 1')).toBeVisible();
});

test("views database table records from the development tools page", async ({ page }) => {
  const taskTitle = `Tools record ${Date.now()}`;
  await createE2eApi(page.request).createTask(taskTitle);
  await page.goto("/tools/");

  await page.getByLabel("Table", { exact: true }).selectOption("tasks");
  await page.getByLabel("Rows to view").selectOption("100");
  await page.getByRole("button", { name: "View records" }).click();
  await expect(page.locator(".query-result")).toContainText(taskTitle);
  await expect(page.locator(".query-result")).toContainText('"count"');
  await expect(page.locator(".query-result")).toContainText('"rows"');
});
