import process from "node:process";
import { createE2eApi } from "./api";
import { expect, test } from "./fixtures";
import * as browserHelpers from "./taskBrowserHelpers";

/** Creates an isolated task label for a test run. */
const unique = (label: string) => `${label} ${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

test("creates a task in the browser", async ({ page }, testInfo) => {
  const title = `Write the first MVP task ${testInfo.retry}-${Date.now()}`;
  const editedTitle = `Write the first persistent MVP task ${testInfo.retry}-${Date.now()}`;

  await page.goto("/");

  await browserHelpers.createTaskThroughUi(page)(title);

  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByRole("button", { name: `Edit task ${title}` })).toHaveCSS("opacity", "1");

  await page.getByRole("button", { name: `View task ${title}` }).click();
  const taskDialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await taskDialog.getByRole("button", { name: "Add date" }).click();
  const dateDialog = page.getByRole("dialog", { name: "Add date" });
  await dateDialog.getByLabel("New date").fill("2026-12-05");
  await dateDialog.getByRole("button", { name: "Save date" }).click();
  await expect(page.locator('time[datetime="2026-12-05"]')).toBeVisible();
  await expect(taskDialog).toBeVisible();
  await taskDialog.getByRole("button", { name: "Close task details" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has("task")).toBe(false);
  await expect(taskDialog).toBeHidden();

  await page.getByRole("button", { name: `Edit task ${title}` }).click();
  await page.getByLabel(`Edit ${title}`).fill(editedTitle);
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText(editedTitle)).toBeVisible();

  await page.getByRole("button", { name: `Delete task ${editedTitle}` }).click();

  await expect(page.getByText(editedTitle)).not.toBeVisible();
});

test("Escape cancels comment editing before closing task details and subtasks can be renamed inline", async ({
  page,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const title = `Escape comment task ${suffix}`;
  const subtaskTitle = `Rename me ${suffix}`;
  const api = createE2eApi(page.request);
  const parent = await api.createTask(title);
  await api.createTask(subtaskTitle, { parentId: parent.id });
  await api.createComment(parent.id, "Saved comment");

  await page.goto("/");
  await page.getByRole("link", { name: title, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  const comment = dialog.locator(".task-comment");
  await comment.getByRole("button", { name: "Edit", exact: true }).click();
  const commentEditor = comment.getByRole("textbox", { name: /Edit comment/ });
  await commentEditor.fill("Unsaved comment edit");
  await commentEditor.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(comment.getByText("Saved comment")).toBeVisible();
  await expect(comment.getByRole("textbox", { name: /Edit comment/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("link", { name: title, exact: true }).click();
  const subtaskEdit = dialog.getByRole("button", { name: `Edit subtask ${subtaskTitle}` });
  const subtaskDelete = dialog.getByRole("button", { name: `Delete subtask ${subtaskTitle}` });
  await expect(subtaskEdit).toHaveCSS("width", "26px");
  await expect(subtaskEdit).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(subtaskDelete).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(subtaskEdit).toHaveText("");
  await expect(subtaskDelete).toHaveText("");
  const subtaskTitleButton = dialog.getByRole("button", { name: subtaskTitle, exact: true });
  const [titleBounds, actionsBounds, rowBounds] = await Promise.all([
    subtaskTitleButton.boundingBox(),
    dialog.locator(".details-subtask-actions").boundingBox(),
    dialog.locator(".details-subtask-row").boundingBox(),
  ]);
  if (!titleBounds || !actionsBounds || !rowBounds) throw new Error("Subtask row controls must be visible");
  expect(actionsBounds.x).toBeGreaterThanOrEqual(titleBounds.x + titleBounds.width);
  expect(rowBounds.x + rowBounds.width - (actionsBounds.x + actionsBounds.width)).toBeLessThan(16);
  await subtaskEdit.click();
  const subtaskInput = dialog.getByRole("textbox", { name: `Edit subtask title ${subtaskTitle}` });
  await subtaskInput.fill("Unsaved subtask title");
  await subtaskInput.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: subtaskTitle, exact: true })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: /Edit subtask title/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.getByRole("link", { name: title, exact: true }).click();
  await dialog.getByRole("button", { name: `Edit subtask ${subtaskTitle}` }).click();
  const savedTitleInput = dialog.getByRole("textbox", { name: `Edit subtask title ${subtaskTitle}` });
  await savedTitleInput.fill(`Renamed ${suffix}`);
  await savedTitleInput.press("Enter");
  await expect(dialog.getByRole("button", { name: `Renamed ${suffix}`, exact: true })).toBeVisible();
});

test("keeps the quick edit Location dropdown available until a destination is selected", async ({
  page,
}, testInfo) => {
  const api = createE2eApi(page.request);
  const projectTitle = `Location picker project ${testInfo.workerIndex}-${Date.now()}`;
  await api.createProject(projectTitle);
  const title = `Location picker task ${testInfo.workerIndex}-${Date.now()}`;
  const task = await api.createTask(title);

  await page.goto("/");
  const row = page.locator(`.task-row[data-task-id="${task.id}"]`);
  await row.getByRole("button", { name: `Edit task ${title}` }).click();
  await expect(row).toHaveAttribute("draggable", "false");
  const locationPicker = row.getByRole("combobox", { name: `Move ${title} to` });
  await expect(locationPicker).toHaveCSS("justify-content", "space-between");
  await expect(locationPicker.locator("span")).toHaveCSS("text-align", "left");
  const bounds = await locationPicker.boundingBox();
  if (bounds === null) throw new Error("Location picker must be visible before opening");
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  const locations = row.getByRole("listbox", { name: `Location for ${title}` });
  await expect(locations).toBeHidden();
  await page.mouse.up();
  await expect(locations).toBeVisible();
  await expect(locationPicker).toBeFocused();
  const pickerBounds = await locationPicker.boundingBox();
  const menuBounds = await locations.boundingBox();
  if (pickerBounds === null || menuBounds === null) throw new Error("Location picker menu must be visible");
  expect(menuBounds.width).toBeGreaterThan(pickerBounds.width);
  expect(menuBounds.width).toBeLessThanOrEqual((await page.evaluate(() => window.innerWidth)) - 32);
  await expect(row.getByRole("button", { name: "Save" })).toBeVisible();
  await locations.getByRole("option", { name: projectTitle }).click();
  await expect(locationPicker).toContainText(projectTitle);
  await expect(locations).toBeHidden();
  await row.getByRole("button", { name: "Save" }).click();

  await page.getByRole("link", { name: projectTitle, exact: true }).click();
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
});

test("opens a copied task URL in its project or Inbox", async ({ context, page }, testInfo) => {
  const api = createE2eApi(page.request);
  const projectTitle = `Shareable project ${testInfo.workerIndex}-${Date.now()}`;
  const project = await api.createProject(projectTitle);
  const projectTaskTitle = `Project task ${testInfo.workerIndex}-${Date.now()}`;
  const inboxTaskTitle = `Inbox task ${testInfo.workerIndex}-${Date.now()}`;
  const projectTask = await api.createTask(projectTaskTitle, { projectId: project.id });
  const inboxTask = await api.createTask(inboxTaskTitle);

  await page.goto(`/?project=${encodeURIComponent(project.id)}`);
  await page.getByRole("link", { name: projectTaskTitle, exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("task")).toBe(projectTask.id);
  await expect.poll(() => new URL(page.url()).searchParams.get("project")).toBe(project.id);

  const projectTaskPage = await context.newPage();
  await projectTaskPage.goto(page.url());
  await expect(projectTaskPage.getByRole("heading", { name: projectTitle, exact: true })).toBeVisible();
  await expect(
    projectTaskPage.getByRole("dialog", { name: `Task details: ${projectTaskTitle}` }),
  ).toBeVisible();
  await projectTaskPage.getByRole("button", { name: "Close task details" }).click();
  await expect.poll(() => new URL(projectTaskPage.url()).searchParams.get("task")).toBeNull();
  await projectTaskPage.close();

  await page.goto("/");
  await page.getByRole("link", { name: inboxTaskTitle, exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("task")).toBe(inboxTask.id);
  await expect(new URL(page.url()).searchParams.get("project")).toBeNull();

  const inboxTaskPage = await context.newPage();
  await inboxTaskPage.goto(page.url());
  await expect(inboxTaskPage.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await expect(inboxTaskPage.getByRole("dialog", { name: `Task details: ${inboxTaskTitle}` })).toBeVisible();
  await inboxTaskPage.close();
});

test("opens projects and tasks in a new tab with the middle mouse button", async ({
  context,
  page,
}, testInfo) => {
  const api = createE2eApi(page.request);
  const projectTitle = `Middle-click project ${testInfo.workerIndex}-${Date.now()}`;
  const project = await api.createProject(projectTitle);
  const taskTitle = `Middle-click task ${testInfo.workerIndex}-${Date.now()}`;
  await api.createTask(taskTitle, { projectId: project.id });

  await page.goto("/");
  const projectTabPromise = context.waitForEvent("page");
  await page.getByRole("link", { name: projectTitle, exact: true }).click({ button: "middle" });
  const projectTab = await projectTabPromise;
  await expect(projectTab.getByRole("heading", { name: projectTitle, exact: true })).toBeVisible();

  const taskTabPromise = context.waitForEvent("page");
  await projectTab.getByRole("link", { name: taskTitle, exact: true }).click({ button: "middle" });
  const taskTab = await taskTabPromise;
  await expect(taskTab.getByRole("heading", { name: projectTitle, exact: true })).toBeVisible();
  await expect(taskTab.getByRole("dialog", { name: `Task details: ${taskTitle}` })).toBeVisible();
});

test("adapts task details to a small mobile viewport", async ({ page }, testInfo) => {
  const title = `Mobile task details with a long wrapping title ${testInfo.workerIndex}-${Date.now()}`;
  await createE2eApi(page.request).createTask(title);
  await page.goto("/");
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("link", { name: title, exact: true }).click();

  const dialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  const bounds = await dialog.boundingBox();
  if (bounds === null) throw new Error("Task details dialog must be visible");
  expect(bounds.x).toBe(0);
  expect(bounds.y).toBe(0);
  expect(bounds.width).toBe(360);
  expect(bounds.height).toBe(640);
  await expect(dialog.getByRole("button", { name: "Close task details" })).toHaveCSS("min-height", "42px");
  await expect(dialog.getByRole("button", { name: "Edit task title" })).toHaveCSS("white-space", "pre-wrap");

  const layout = dialog.locator(".task-details-layout");
  expect(await layout.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(dialog.locator(".task-subtasks-card")).toBeHidden();
  await dialog.getByRole("button", { name: "Subtasks" }).click();
  await expect(dialog.locator(".task-subtasks-card")).toBeVisible();
  await expect(dialog.getByLabel("New subtask title")).toBeFocused();
  const subtaskTitle = `Visible mobile subtask ${testInfo.workerIndex}-${Date.now()}`;
  await dialog.getByLabel("New subtask title").fill(subtaskTitle);
  await dialog.locator(".details-subtask-add").getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("button", { name: subtaskTitle, exact: true })).toBeVisible();
  expect(
    await dialog.locator(".task-subtasks-card").evaluate((card) => {
      const cardRect = card.getBoundingClientRect();
      const bodyRect = card.querySelector(".task-subtasks-body")?.getBoundingClientRect();
      return bodyRect !== undefined && bodyRect !== null && bodyRect.bottom <= cardRect.bottom;
    }),
  ).toBe(true);
  const metadataTop = await dialog
    .locator(".task-details-sidebar")
    .evaluate((element) => element.getBoundingClientRect().top);
  const subtasksTop = await dialog
    .locator(".task-subtasks-card")
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(metadataTop).toBeLessThan(subtasksTop);

  await dialog.getByLabel("Project, section, or Inbox").scrollIntoViewIfNeeded();
  await expect(dialog.getByLabel("Project, section, or Inbox")).toBeVisible();
  await expect(dialog.locator(".task-comments")).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Labels" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Comments" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Date" })).toBeVisible();
  await dialog.getByRole("button", { name: "Labels" }).click();
  await expect(dialog.getByRole("textbox", { name: "Labels" })).toBeFocused();
  await dialog.getByRole("button", { name: "Comments" }).click();
  await expect(dialog.locator(".task-comments")).toBeVisible();
  await expect(dialog.getByLabel("Add comment")).toBeFocused();
  expect(
    await dialog.locator(".task-comments").evaluate((comments) => {
      const button = comments.querySelector<HTMLElement>(".btn-primary");
      const formCard = comments.querySelector<HTMLElement>(".card");
      return (
        button !== null &&
        formCard !== null &&
        button.getBoundingClientRect().width >= formCard.getBoundingClientRect().width - 34
      );
    }),
  ).toBe(true);
  await dialog.getByRole("button", { name: "Date" }).click();
  const dateDialog = dialog.getByRole("dialog", { name: "Add date" });
  await expect(dateDialog).toBeVisible();
  await expect(dateDialog.getByLabel("New date")).toBeFocused();
});

test("adapts the Add date picker to a small mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add task Q" }).click();
  const addTaskDialog = page.getByRole("dialog", { name: "Add task" });
  await addTaskDialog.getByRole("button", { name: /Add date/ }).click();

  const dateDialog = page.getByRole("dialog", { name: "Add date" });
  const backdrop = page.locator(".task-date-picker-backdrop");
  await expect(dateDialog).toBeVisible();
  expect(
    await backdrop.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return rect.x === 0 && rect.y === 0 && rect.width === 320 && rect.height === 568;
    }),
  ).toBe(true);
  expect(
    await dateDialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return (
        rect.left === 0 &&
        rect.right === 320 &&
        rect.bottom === 568 &&
        element.scrollWidth <= element.clientWidth
      );
    }),
  ).toBe(true);

  const today = dateDialog.getByRole("button", { name: "Today" });
  const tomorrow = dateDialog.getByRole("button", { name: "Tomorrow" });
  const quickDateLayout = await Promise.all([today.boundingBox(), tomorrow.boundingBox()]);
  if (quickDateLayout.some((box) => box === null)) throw new Error("Quick date buttons must be visible");
  expect(quickDateLayout[0]?.y).toBe(quickDateLayout[1]?.y);
  expect(quickDateLayout[0]?.height).toBeGreaterThanOrEqual(44);
  await expect(dateDialog.locator('[aria-current="date"]')).toBeVisible();
  expect(
    await dateDialog
      .locator(".date-picker-grid")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);

  await tomorrow.click();
  const expectedTomorrow = new Date();
  expectedTomorrow.setDate(expectedTomorrow.getDate() + 1);
  await expect(dateDialog.getByLabel("New task date")).toHaveValue(
    expectedTomorrow.toLocaleDateString("en-CA"),
  );
  await expect(dateDialog).toBeVisible();
  await dateDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dateDialog).toHaveCount(0);
  await expect(addTaskDialog).toBeVisible();
});

test("keeps optional Add task fields collapsed on mobile until requested", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.goto("/");
    await page.getByLabel("Login").fill("admin");
    await page.getByRole("textbox", { name: "Password" }).fill("todoist-e2e-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    const quickAdd = page.getByRole("button", { name: "Quick add task" });
    await expect(quickAdd).toBeVisible();
    const quickAddBounds = await quickAdd.boundingBox();
    if (quickAddBounds === null) throw new Error("Mobile quick-add button must be visible");
    expect(quickAddBounds.x + quickAddBounds.width).toBeLessThanOrEqual(360);
    expect(quickAddBounds.y + quickAddBounds.height).toBeLessThanOrEqual(640);
    await quickAdd.click();
    const dialog = page.getByRole("dialog", { name: "Add task" });
    const shortcuts = dialog.locator(".add-task-mobile-shortcuts");

    await expect(dialog.getByLabel("New task description")).toBeHidden();
    await shortcuts.getByRole("button", { name: "Description" }).click();
    await expect(dialog.getByLabel("New task description")).toBeFocused();
    await dialog.getByRole("button", { name: "Clear description and hide section" }).click();
    await expect(shortcuts.getByRole("button", { name: "Description" })).toBeVisible();

    await shortcuts.getByRole("button", { name: "Labels" }).click();
    await expect(dialog.getByLabel("New task labels")).toBeFocused();
    await dialog.getByRole("button", { name: "Remove labels and hide section" }).click();
    await expect(shortcuts.getByRole("button", { name: "Labels" })).toBeVisible();

    await shortcuts.getByRole("button", { name: "Date", exact: true }).click({ timeout: 5000 });
    const dateDialog = dialog.getByRole("dialog", { name: "Add date" });
    await expect(dateDialog).toBeVisible();
    await expect(dateDialog.getByLabel("New task date")).toBeFocused();
  } finally {
    await context.close().catch(() => undefined);
  }
});

test("does not show mobile Add task shortcuts in the desktop dialog", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add task Q" }).click();
  const dialog = page.getByRole("dialog", { name: "Add task" });
  await expect(dialog.locator(".add-task-mobile-shortcuts")).toBeHidden();
  await expect(dialog.getByLabel("New task description")).toBeVisible();
  await expect(dialog.getByLabel("Add task project")).toBeVisible();
  await expect(dialog.getByLabel("New task labels")).toBeVisible();
});

test("shows truncated descriptions and comment counts in task rows", async ({ page }, testInfo) => {
  const title = `Task row details ${testInfo.workerIndex}-${Date.now()}`;
  const description = Array.from({ length: 24 }, () => "A long task description").join(" ");
  const api = createE2eApi(page.request);
  const created = await api.createTask(title);
  await api.updateTask(created.id, { description });
  await api.createComment(created.id, "First row comment\nSecond paragraph");
  await api.createComment(created.id, "Second row comment");
  await page.goto("/");

  const row = page.locator(".task-row").filter({ has: page.getByRole("link", { name: title, exact: true }) });
  const descriptionPreview = row.locator(".task-description-preview");
  await expect(descriptionPreview).toHaveText(description);
  await expect(descriptionPreview).toHaveCSS("text-overflow", "ellipsis");
  await expect(descriptionPreview).toHaveCSS("white-space", "nowrap");
  expect(await descriptionPreview.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
    true,
  );

  await row.getByRole("link", { name: title, exact: true }).click();
  const taskDialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await expect(taskDialog.getByText("First row comment")).toBeVisible();
  await expect(taskDialog.getByText("Second row comment")).toBeVisible();
  await expect(taskDialog.locator(".comment-markdown").first()).toHaveCSS("text-align", "left");
  const firstMarkdownBlock = taskDialog.locator(".task-comment").first().locator(".comment-markdown");
  await expect(firstMarkdownBlock.locator("p")).toHaveCount(2);
  await expect(firstMarkdownBlock).toHaveCSS("background-color", "rgb(248, 247, 245)");
  await expect(firstMarkdownBlock.locator("p").first()).toHaveCSS("display", "block");
  await expect(firstMarkdownBlock.locator("p").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await taskDialog.getByRole("button", { name: "Close task details" }).click();
  await expect(row.getByLabel("2 comments")).toContainText("2");
  await row.getByRole("link", { name: title, exact: true }).click();
  const comments = taskDialog.locator(".task-comment");
  const firstComment = comments.filter({ hasText: "First row comment" });
  const firstCommentIndex = await firstComment.evaluate((element) =>
    Array.from(element.parentElement?.querySelectorAll(".task-comment") ?? []).indexOf(element),
  );
  const firstCommentAtIndex = comments.nth(firstCommentIndex);
  await firstComment.getByRole("button", { name: "Edit", exact: true }).click();
  const commentEditor = firstCommentAtIndex.locator("textarea");
  await expect(commentEditor).toBeFocused();
  await expect(commentEditor).toHaveJSProperty(
    "selectionStart",
    "First row comment\nSecond paragraph".length,
  );
  await expect(commentEditor).toHaveJSProperty("selectionEnd", "First row comment\nSecond paragraph".length);
  await commentEditor.fill("Edited first comment");
  await firstCommentAtIndex.getByRole("button", { name: "Save comment" }).click();
  const editedComment = comments.locator(".comment-markdown").filter({ hasText: "Edited first comment" });
  await expect(editedComment).toHaveText("Edited first comment");
  await comments
    .filter({ hasText: "Second row comment" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(comments).toHaveCount(1);
  await expect(editedComment).toHaveText("Edited first comment");
});

test("saves comment attachments on submit and serves them through the authenticated API", async ({
  page,
}, testInfo) => {
  test.setTimeout(60000);
  const title = `Attachment comment ${testInfo.workerIndex}-${Date.now()}`;
  await createE2eApi(page.request).createTask(title);
  await page.goto("/");
  await page.getByRole("link", { name: title, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    const clipboardFiles = new DataTransfer();
    clipboardFiles.items.add(new File(["Pasted attachment"], "pasted.txt", { type: "text/plain" }));
    document.body.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: clipboardFiles }),
    );
  });
  await expect(page.getByText("Файл «pasted.txt» прикреплён", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /pasted.txt/ })).toBeVisible();
  await dialog.getByLabel("Add comment").fill("Read **the notes**");
  await dialog
    .getByLabel("Attach files to comment")
    .setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes") });
  await expect(page.getByText("Файл «notes.md» прикреплён", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Add comment" }).click();
  await expect(dialog.locator(".comment-markdown strong")).toHaveText("the notes");
  const attachmentLink = dialog.getByRole("link", { name: /notes.md/ });
  await expect(attachmentLink).toBeVisible();
  const attachmentPath = await attachmentLink.getAttribute("href");
  expect(attachmentPath).toMatch(/^\/attachments\//);
  const row = page.locator(".task-row").filter({ has: page.getByRole("link", { name: title, exact: true }) });
  await expect(row.getByLabel("Task has attachments")).toBeVisible();
  await dialog.getByRole("button", { name: "Close task details" }).click();
  await page.getByRole("link", { name: "Attachments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Attachments" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Attachments" })).toBeVisible();
  const pastedAttachmentRow = page
    .locator(".attachment-library-item")
    .filter({ hasText: title })
    .filter({ hasText: "pasted.txt" });
  await expect(pastedAttachmentRow.getByRole("link", { name: "pasted.txt" })).toBeVisible();
  await expect(page.getByRole("link", { name: /notes\.md/ }).first()).toBeVisible();
  await expect(pastedAttachmentRow.getByRole("link", { name: title, exact: true })).toBeVisible();
  await expect(pastedAttachmentRow.getByText("17 B", { exact: true })).toBeVisible();
  await pastedAttachmentRow.getByRole("link", { name: title, exact: true }).click();
  const reopenedDialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await expect(reopenedDialog.getByRole("button", { name: "Remove attachment pasted.txt" })).toBeVisible();
  await reopenedDialog.getByRole("button", { name: "Remove attachment pasted.txt" }).click();
  await expect(reopenedDialog.getByRole("link", { name: /pasted\.txt/ })).toHaveCount(0);
  await expect(reopenedDialog.getByRole("link", { name: /notes\.md/ })).toBeVisible();
  await attachmentLink.locator("..").getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByLabel("Preview notes.md").locator("pre")).toHaveText("# Notes");
  const backendPort = process.env.E2E_BACKEND_PORT ?? "3100";
  const response = await page.request.get(`http://127.0.0.1:${backendPort}${attachmentPath}`);
  expect(response.ok()).toBe(true);
  expect(await response.text()).toBe("# Notes");
});

test("adds, suggests, and removes labels with the shared label picker", async ({ page }, testInfo) => {
  const sourceTitle = `Label source ${testInfo.workerIndex}-${Date.now()}`;
  const targetTitle = `Label target ${testInfo.workerIndex}-${Date.now()}`;
  await createE2eApi(page.request).createTask(targetTitle);
  await page.goto("/");
  await page.getByRole("button", { name: "Add task Q" }).click();
  const addTaskDialog = page.getByRole("dialog", { name: "Add task" });
  await addTaskDialog.getByLabel("New task title").fill(sourceTitle);
  await addTaskDialog.getByLabel("New task labels").fill("shared");
  await addTaskDialog.getByLabel("New task labels").press("Enter");
  await expect(addTaskDialog.locator(".label-picker-chip")).toContainText("shared");
  await addTaskDialog.getByRole("button", { name: "Add task", exact: true }).click();

  await page.getByRole("link", { name: targetTitle, exact: true }).click();
  const taskDialog = page.getByRole("dialog", { name: `Task details: ${targetTitle}` });
  const labelInput = taskDialog.getByRole("textbox", { name: "Labels" });
  await labelInput.click();
  await taskDialog.getByRole("option", { name: "shared", exact: true }).click();
  await expect(taskDialog.locator(".label-picker-chip")).toContainText("shared");
  await taskDialog.getByRole("button", { name: "Remove label shared" }).click();
  await expect(taskDialog.locator(".label-picker-chip")).toHaveCount(0);
  await labelInput.fill("custom");
  await labelInput.press("Enter");
  await expect(taskDialog.locator(".label-picker-chip")).toContainText("custom");
  await labelInput.fill("discarded");
  await labelInput.press("Escape");
  await expect(labelInput).toHaveValue("");
  await expect(taskDialog).toBeVisible();
});

test("edits task details and copies all Markdown", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const api = createE2eApi(page.request);
  const projectTitle = unique("Task home");
  const project = await api.createProject(projectTitle);
  const sectionTitle = unique("Task section");
  await api.createSection(sectionTitle, project.id);
  const title = unique("Detailed task");
  await api.createTask(title, { projectId: project.id });
  await page.goto(`/?project=${encodeURIComponent(project.id)}`);
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  await page.keyboard.press("Control+k");
  const searchPalette = page.locator(".search-palette-backdrop");
  await expect(searchPalette).toBeVisible();
  expect(await searchPalette.evaluate((element) => element.parentElement === document.body)).toBe(true);
  await expect(searchPalette).toHaveCSS("z-index", "2000");
  await page.getByRole("textbox", { name: "Search or type a command" }).fill(title);
  await page.locator(".search-palette .search-result").filter({ hasText: title }).click();
  const taskDialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await expect(taskDialog.getByRole("link", { name: projectTitle, exact: true })).toBeVisible();
  await expect(taskDialog.locator(".task-details-breadcrumbs")).toHaveCount(0);
  await expect(taskDialog.locator(".task-details-header-path")).toContainText(title);
  await expect(taskDialog.locator(".task-subtasks-card")).toBeVisible();
  await expect(taskDialog.getByRole("button", { name: "Add comment" })).toHaveClass(/btn-primary/);
  await expect(taskDialog.getByRole("button", { name: "Add", exact: true })).toHaveClass(/btn-primary/);
  await taskDialog.getByRole("button", { name: "Edit task title" }).click();
  const detailTitle = page.getByLabel("Edit task title");
  await expect(detailTitle).toHaveJSProperty("tagName", "TEXTAREA");
  await detailTitle.fill("line one\nline two\nline three");
  expect(
    await detailTitle.evaluate((element) => Number.parseFloat(getComputedStyle(element).height)),
  ).toBeGreaterThan(38);
  await page.getByLabel("Edit task title").press("Escape");
  await expect(taskDialog.getByRole("button", { name: "Edit task title" })).toHaveText(title);
  await taskDialog.getByRole("button", { name: "Edit task description" }).click();
  const detailDescription = page.getByLabel("Edit task description");
  await expect(detailDescription).toHaveJSProperty("tagName", "TEXTAREA");
  await detailDescription.fill("unsaved\ndescription\nwith multiple lines");
  expect(
    await detailDescription.evaluate((element) => Number.parseFloat(getComputedStyle(element).height)),
  ).toBeGreaterThan(38);
  await page.getByLabel("Edit task description").press("Escape");
  await expect(taskDialog.getByRole("button", { name: "Edit task description" })).toHaveText(
    "Add description",
  );
  await taskDialog.getByRole("button", { name: "Edit task description" }).click();
  await page.getByLabel("Edit task description").fill("Task details saved from the dialog");
  await page.getByRole("button", { name: "Save" }).click();
  await taskDialog.getByRole("button", { name: /Add date/ }).click();
  await expect(page.getByRole("dialog", { name: "Add date" })).toBeVisible();
  const dateDialog = page.getByRole("dialog", { name: "Add date" });
  await expect(dateDialog.getByRole("button", { name: "Today" })).toBeVisible();
  await expect(dateDialog.getByRole("button", { name: "Tomorrow" })).toBeVisible();
  const todayCell = dateDialog.locator('[aria-current="date"]');
  await expect(todayCell).toBeVisible();
  await expect
    .poll(() => todayCell.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgb(255, 214, 208)");
  await dateDialog.getByRole("button", { name: "Today" }).click();
  await expect
    .poll(() =>
      dateDialog.locator('[aria-pressed="true"]').evaluate((element) => getComputedStyle(element).boxShadow),
    )
    .toContain("rgb(200, 58, 45)");
  await expect(dateDialog).toBeVisible();
  await expect(page.getByLabel("New date")).toHaveValue(new Date().toLocaleDateString("en-CA"));
  await dateDialog.getByRole("button", { name: "Save date" }).click();
  await expect(taskDialog.locator(".task-detail-date")).toHaveText("today");
  await taskDialog.locator(".task-detail-date").click();
  await expect(page.getByRole("dialog", { name: "Change date" })).toBeVisible();
  await page.getByLabel("New date").press("Escape");
  await expect(taskDialog).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Change date" })).toHaveCount(0);
  await taskDialog.locator(".task-detail-date").click();
  await page.getByLabel("New date").fill("2026-11-01");
  await page.getByRole("dialog", { name: "Change date" }).getByRole("button", { name: "Save date" }).click();
  await taskDialog.getByRole("textbox", { name: "Labels" }).fill("work");
  await page.keyboard.press("Enter");
  await expect(taskDialog.getByText("work", { exact: true })).toBeVisible();
  await taskDialog.getByRole("textbox", { name: "Labels" }).fill("review");
  await page.keyboard.press("Enter");
  const commentEditor = page.getByLabel("Add comment");
  await expect(commentEditor).toHaveJSProperty("tagName", "TEXTAREA");
  await commentEditor.fill("First\ncomment");
  expect(
    await commentEditor.evaluate((element) => Number.parseFloat(getComputedStyle(element).height)),
  ).toBeGreaterThan(38);
  await page.getByRole("button", { name: "Add comment" }).click();
  const detailSubtaskTitle = page.getByLabel("New subtask title");
  await expect(detailSubtaskTitle).toHaveJSProperty("tagName", "TEXTAREA");
  await detailSubtaskTitle.fill("Nested from details");
  await page.getByLabel("New subtask title").press("Enter");
  const locationPicker = taskDialog.getByLabel("Project, section, or Inbox");
  const optionLabels = await locationPicker.locator("option").allTextContents();
  expect(optionLabels).toEqual(
    [...optionLabels].sort(
      (left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }) || left.localeCompare(right),
    ),
  );
  expect(optionLabels).toContain(`${projectTitle} / ${sectionTitle}`);
  await locationPicker.selectOption({ label: `${projectTitle} / ${sectionTitle}` });
  await expect(taskDialog.locator(".task-details-header-path")).toContainText(sectionTitle);
  await expect(taskDialog.getByRole("link", { name: projectTitle, exact: true }).first()).toBeVisible();
  const projectHref = await taskDialog
    .getByRole("link", { name: projectTitle, exact: true })
    .first()
    .getAttribute("href");
  if (projectHref === null) throw new Error("Missing project navigation link");
  await page.goto(projectHref);
  await expect(
    page
      .getByRole("region", { name: `Section ${sectionTitle}` })
      .getByRole("link", { name: title, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: title, exact: true }).click();
  const reopenedDialog = page.getByRole("dialog", { name: `Task details: ${title}` });
  await expect(reopenedDialog.getByRole("button", { name: "Edit task description" })).toHaveText(
    "Task details saved from the dialog",
  );
  await expect(reopenedDialog.locator(".task-detail-date")).toHaveAttribute("title", "Due 2026-11-01");
  await expect(reopenedDialog.locator(".label-picker-chip").nth(0)).toContainText("work");
  await expect(reopenedDialog.locator(".label-picker-chip").nth(1)).toContainText("review");
  await expect(reopenedDialog.locator(".task-comment .comment-markdown p")).toHaveText(["First", "comment"]);
  await expect(
    reopenedDialog.getByRole("button", { name: "Nested from details", exact: true }),
  ).toBeVisible();
  await reopenedDialog.getByRole("button", { name: "Nested from details", exact: true }).click();
  const childDialog = page.getByRole("dialog", { name: "Task details: Nested from details" });
  await expect(childDialog.getByRole("link", { name: title, exact: true })).toBeVisible();
  const parentHref = await childDialog.getByRole("link", { name: title, exact: true }).getAttribute("href");
  if (parentHref === null) throw new Error("Missing parent task link");
  await page.goto(parentHref);
  await expect(page.getByRole("dialog", { name: `Task details: ${title}` })).toBeVisible();
  const comment = page.locator(".task-comment");
  await comment.getByRole("button", { name: "Edit", exact: true }).click();
  const editedCommentEditor = comment.locator("textarea");
  await editedCommentEditor.fill("Edited comment");
  await editedCommentEditor.press("Control+Enter");
  await expect(comment).toContainText("Edited comment");
  await expect(comment.locator("textarea")).toHaveCount(0);
  await comment.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(comment).not.toBeVisible();
  await page.getByRole("button", { name: "Close task details" }).click();

  await page.goto("/dates");
  const datedTasks = page.getByLabel("Dates tasks");
  await expect(datedTasks).toContainText(title);
  await datedTasks.getByRole("link", { name: "work", exact: true }).first().click();
  await expect(page).toHaveURL(/\/labels\?label=work/);
  await expect(page.getByLabel("Label: work tasks")).toContainText(title);
  await page.getByRole("button", { name: "Inbox", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/labels");
  const navigationProjectTitle = unique("Navigate project");
  await api.createProject(navigationProjectTitle);
  await page.goto("/dates");
  await page.getByRole("link", { name: navigationProjectTitle, exact: true }).click();
  await expect(page).toHaveURL(/\/?project=/);
  await expect(page.getByRole("heading", { name: navigationProjectTitle })).toBeVisible();

  await page.getByRole("link", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: "Copy all markdown" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(title);
  const copiedMarkdown = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedMarkdown).toContain(title);
  expect(copiedMarkdown.match(/^# /gm)).toHaveLength(1);
});
