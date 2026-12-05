import { createE2eApi } from "./api";
import { expect, test } from "./fixtures";

test("Playwright API creates and clears individual data tables", async ({ page }, testInfo) => {
  const api = createE2eApi(page.request);
  const project = await api.createProject(`API project ${testInfo.workerIndex}-${Date.now()}`);
  const section = await api.createSection("API section", project.id);
  const task = await api.createTask("API task", { projectId: project.id, sectionId: section.id });
  await api.createComment(task.id, "Seeded comment");
  const attachment = await api.createAttachment(task.id, {
    name: "seed.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("seed data"),
  });

  await page.goto(`/?project=${encodeURIComponent(project.id)}`);
  await page.getByRole("link", { name: task.title, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Task details: ${task.title}` });
  await expect(dialog.getByText("Seeded comment")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /seed.txt/ })).toBeVisible();
  expect(attachment.attachment.size).toBe(Buffer.byteLength("seed data"));

  expect((await api.clearTable("task_comments")).deleted).toBe(2);
  await dialog.getByRole("button", { name: "Close task details" }).click();
  await expect(page).not.toHaveURL(/task=/);
  await page.reload();
  await expect(page.getByRole("link", { name: task.title, exact: true })).toBeVisible();
  await page.getByRole("link", { name: task.title, exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: `Task details: ${task.title}` }).locator(".task-comment"),
  ).toHaveCount(0);

  expect((await api.clearTable("tasks")).deleted).toBe(1);
  expect((await api.clearTable("sections")).deleted).toBe(1);
  expect((await api.clearTable("projects")).deleted).toBe(1);
});
