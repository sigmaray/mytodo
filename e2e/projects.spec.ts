import { createE2eApi } from "./api";
import { expect, test } from "./fixtures";
import * as browserHelpers from "./taskBrowserHelpers";

/** Creates an isolated project label for a test run. */
const unique = (label: string) => `${label} ${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

test("renames the current project inline from its heading", async ({ page }, testInfo) => {
  const projectTitle = `Inline rename ${testInfo.workerIndex}-${Date.now()}`;
  const renamedTitle = `${projectTitle} updated`;
  await page.goto("/");
  await browserHelpers.createProject(page)(projectTitle);

  await page.getByRole("button", { name: "Edit project name" }).click();
  await page.getByRole("textbox", { name: "Project title" }).fill(renamedTitle);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("heading", { name: renamedTitle, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: renamedTitle, exact: true })).toBeVisible();
});

test("saves project description Markdown with Ctrl+Enter", async ({ page }, testInfo) => {
  const projectTitle = `Markdown description ${testInfo.workerIndex}-${Date.now()}`;
  await page.goto("/");
  await browserHelpers.createProject(page)(projectTitle);

  await page.getByRole("button", { name: "Add description" }).click();
  const description = page.getByLabel("Scope description");
  await expect(page.getByText("Press Ctrl+Enter to save.")).toBeVisible();
  await description.fill("## Project notes\n**Ship** with *care*\nNext paragraph");
  await description.press("Control+Enter");

  await expect(page.getByRole("heading", { name: "Project notes" })).toBeVisible();
  await expect(page.locator(".scope-description strong")).toHaveText("Ship");
  await expect(page.locator(".scope-description em")).toHaveText("care");
  await expect(page.locator(".scope-description .comment-markdown")).toHaveCSS("display", "grid");
  await expect(page.locator(".scope-description .comment-markdown p")).toHaveCount(2);
});

test("previews, validates, and replaces project tasks and sections from Markdown", async ({
  page,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const projectTitle = `Markdown import ${suffix}`;
  const api = createE2eApi(page.request);
  const project = await api.createProject(projectTitle);
  const oldSection = await api.createSection(`Old section ${suffix}`, project.id);
  const oldRoot = await api.createTask(`Old root ${suffix}`, { projectId: project.id });
  await api.createTask(`Old child ${suffix}`, { projectId: project.id, parentId: oldRoot.id });
  await api.createTask(`Old section task ${suffix}`, { projectId: project.id, sectionId: oldSection.id });
  await api.createComment(oldRoot.id, "Old comment");
  const oldAttachment = await api.createAttachment(
    oldRoot.id,
    { name: "old.txt", mimeType: "text/plain", buffer: Buffer.from("old attachment") },
    "Attachment comment",
  );

  await page.goto(`/?project=${encodeURIComponent(project.id)}`);
  await page.getByRole("button", { name: "Edit project as Markdown" }).click();
  const editor = page.getByRole("dialog", { name: "Edit project as Markdown" });
  const markdown = editor.getByRole("textbox", { name: "Project Markdown" });
  await expect(editor.getByRole("note")).toContainText("comments, and attachment files");
  await expect(markdown).toContainText(`Old root ${suffix}`);

  await markdown.fill(
    `# ${projectTitle}\n\n- [ ] New root\n  - [x] New child\n\n## New section\n\n- [ ] New section task`,
  );
  await editor.getByRole("button", { name: "Verify and Preview" }).click();
  await expect(page.getByText("Markdown verified successfully.")).toBeVisible();
  const preview = page.getByRole("dialog", { name: "Markdown preview" });
  await expect(preview).toContainText("New child");
  await expect(preview.locator(".task-row")).toHaveCount(3);
  await expect(preview.locator(".task-children .task-row")).toHaveCount(1);
  await expect(preview.getByRole("heading", { name: "New section", level: 2 })).toBeVisible();
  await expect(preview.locator('.task-row input[type="checkbox"]').nth(1)).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(editor).toBeVisible();

  await markdown.fill(`# ${projectTitle}\n\nunsupported content`);
  await editor.getByRole("button", { name: "Verify and Save" }).click();
  await expect(editor.getByRole("alert")).toContainText("use “- [ ] Task” or “## Section” syntax");
  const oldAttachmentResponse = await page.request.get(`/attachments/${oldAttachment.attachment.id}`);
  expect(oldAttachmentResponse.status()).toBe(200);

  await markdown.fill(
    `# ${projectTitle}\n\n- [ ] New root\n  - [x] New child\n\n## New section\n\n- [ ] New section task`,
  );
  await editor.getByRole("button", { name: "Verify and Save" }).click();
  await expect(page.getByText("Project saved successfully.")).toBeVisible();
  await expect(editor).toBeHidden();
  await page.reload();

  await expect(page.getByRole("link", { name: "New root", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "New child", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "New section task", exact: true })).toBeVisible();
  const replacedTasksResponse = await page.request.get("/tasks");
  const replacedTasksBody = (await replacedTasksResponse.json()) as {
    tasks: Array<{ title: string; comments: Array<{ body: string }> }>;
  };
  expect(replacedTasksBody.tasks.some((task) => task.title === `Old root ${suffix}`)).toBe(false);
  expect(
    replacedTasksBody.tasks.flatMap((task) => task.comments.map((comment) => comment.body)),
  ).not.toContain("Old comment");
  expect((await page.request.get(`/attachments/${oldAttachment.attachment.id}`)).status()).toBe(404);
  const sectionsResponse = await page.request.get("/sections");
  const sectionsBody = (await sectionsResponse.json()) as { sections: Array<{ title: string }> };
  expect(sectionsBody.sections.some((section) => section.title === `Old section ${suffix}`)).toBe(false);
  expect(sectionsBody.sections.some((section) => section.title === "New section")).toBe(true);
});

test("includes nested projects and their tasks in the full advanced Markdown export", async ({
  page,
}, testInfo) => {
  const api = createE2eApi(page.request);
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const parent = await api.createProject(`Export parent ${suffix}`);
  const child = await api.createProject(`Export child ${suffix}`, parent.id);
  await api.createTask(`Nested export task ${suffix}`, { projectId: child.id });

  await page.goto("/export");
  await page.getByRole("button", { name: "Preview all advanced markdown" }).click();
  const preview = page.getByRole("dialog", { name: "Advanced markdown preview" });
  await expect(preview).toContainText(`## Export parent ${suffix} / Export child ${suffix}`);
  await expect(preview).toContainText(`Nested export task ${suffix}`);
});

test("downloads Advanced Markdown and JSON ZIP exports for Inbox, project, and all data", async ({
  page,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const api = createE2eApi(page.request);
  const project = await api.createProject(`ZIP export ${suffix}`);
  const inboxTask = await api.createTask(`Inbox attachment task ${suffix}`);
  const projectTask = await api.createTask(`Project attachment task ${suffix}`, { projectId: project.id });
  const inboxAttachment = await api.createAttachment(
    inboxTask.id,
    { name: "inbox file.txt", mimeType: "text/plain", buffer: Buffer.from("inbox") },
    "Inbox attachment",
  );
  const projectAttachment = await api.createAttachment(
    projectTask.id,
    { name: "project file.txt", mimeType: "text/plain", buffer: Buffer.from("project") },
    "Project attachment",
  );
  const downloadedAttachmentIds: Array<string> = [];
  page.on("response", (response) => {
    const match = response.url().match(/\/attachments\/([^/?]+)/);
    if (match !== null) downloadedAttachmentIds.push(decodeURIComponent(match[1] ?? ""));
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  for (const [label, filename] of [
    ["Download markdown", "Inbox.md"],
    ["Download advanced markdown", "Inbox-advanced.md"],
    ["Download JSON", "Inbox.json"],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    expect((await downloadPromise).suggestedFilename()).toBe(filename);
  }
  for (const [label, filename] of [
    ["JSON with attachments (ZIP)", "Inbox-json.zip"],
    ["Advanced markdown with attachments (ZIP)", "Inbox-advanced.zip"],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    expect((await downloadPromise).suggestedFilename()).toBe(filename);
  }
  expect(downloadedAttachmentIds).toContain(inboxAttachment.attachment.id);
  expect(downloadedAttachmentIds).not.toContain(projectAttachment.attachment.id);
  await page.getByRole("button", { name: "Close export options" }).click();

  await page.goto(`/?project=${encodeURIComponent(project.id)}`);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  for (const [label, filename] of [
    ["Download markdown", `ZIP-export-${suffix}.md`],
    ["Download advanced markdown", `ZIP-export-${suffix}-advanced.md`],
    ["Download JSON", `ZIP-export-${suffix}.json`],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    expect((await downloadPromise).suggestedFilename()).toBe(filename);
  }
  for (const [label, filename] of [
    ["JSON with attachments (ZIP)", `ZIP-export-${suffix}-json.zip`],
    ["Advanced markdown with attachments (ZIP)", `ZIP-export-${suffix}-advanced.zip`],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    expect((await downloadPromise).suggestedFilename()).toBe(filename);
  }
  expect(downloadedAttachmentIds).toContain(projectAttachment.attachment.id);
  await page.getByRole("button", { name: "Close export options" }).click();

  await page.goto("/export");
  for (const [label, filename] of [
    ["Export all JSON with attachments (ZIP)", "mytodo-json.zip"],
    ["Export all advanced markdown with attachments (ZIP)", "mytodo-advanced.zip"],
  ]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    expect((await downloadPromise).suggestedFilename()).toBe(filename);
  }
  expect(downloadedAttachmentIds).toContain(inboxAttachment.attachment.id);
  expect(downloadedAttachmentIds).toContain(projectAttachment.attachment.id);
});

test("creates subprojects and drags projects into and out of a parent", async ({ page }, testInfo) => {
  const suffix = `${Date.now()}-${testInfo.workerIndex}`;
  const root = `Root ${suffix}`;
  const child = `Child ${suffix}`;
  const grandchild = `Grandchild ${suffix}`;
  await page.goto("/");
  await browserHelpers.createProject(page)(root);
  await page.locator(`summary[aria-label="Project menu ${root}"]`).click();
  await page.getByRole("button", { name: "＋ Add subproject" }).click();
  await page.getByLabel("Project title").fill(child);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".project-nav-row").filter({ hasText: child })).toHaveCSS(
    "padding-inline-start",
    "18px",
  );
  await page.locator(`summary[aria-label="Project menu ${child}"]`).click();
  await page.getByRole("button", { name: "＋ Add subproject" }).click();
  await page.getByLabel("Project title").fill(grandchild);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await browserHelpers.dragProjectTo(page)(grandchild, root, 0.5);
  await expect(page.locator(".project-nav-row").filter({ hasText: grandchild })).toHaveCSS(
    "padding-inline-start",
    "18px",
  );
  await browserHelpers.dragProjectTo(page)(grandchild, root, 0.1);
  await expect(page.locator(".project-nav-row").filter({ hasText: grandchild })).toHaveCSS(
    "padding-inline-start",
    "0px",
  );
  await page.reload();
  await expect(
    page
      .locator(".project-nav-row")
      .filter({ has: page.getByRole("link", { name: grandchild, exact: true }) }),
  ).toHaveCSS("padding-inline-start", "0px");
});

test("reorders projects reliably before and after siblings and persists the order", async ({
  page,
}, testInfo) => {
  const suffix = `${Date.now()}-${testInfo.workerIndex}`;
  const first = `Drag first ${suffix}`;
  const middle = `Drag middle ${suffix}`;
  const last = `Drag last ${suffix}`;
  await page.goto("/");
  await browserHelpers.createProjects(page)([first, middle, last]);
  await browserHelpers.dragProjectTo(page)(last, first, 0.1);
  await expect
    .poll(() =>
      page
        .locator(".project-nav-row")
        .evaluateAll((rows) => rows.map((row) => row.querySelector("a.nav-button")?.textContent?.trim())),
    )
    .toContain(first);
  const order = async () =>
    page
      .locator(".project-nav-row")
      .evaluateAll((rows) => rows.map((row) => row.querySelector("a.nav-button")?.textContent?.trim()));
  await expect
    .poll(async () => {
      const rows = await order();
      return rows.indexOf(last) < rows.indexOf(first) && rows.indexOf(first) < rows.indexOf(middle);
    })
    .toBe(true);
  await browserHelpers.dragProjectTo(page)(last, middle, 0.9);
  await expect
    .poll(async () => {
      const rows = await order();
      return rows.indexOf(first) < rows.indexOf(middle) && rows.indexOf(middle) < rows.indexOf(last);
    })
    .toBe(true);
  await page.reload();
  await expect
    .poll(async () => {
      const rows = await order();
      return rows.indexOf(first) < rows.indexOf(middle) && rows.indexOf(middle) < rows.indexOf(last);
    })
    .toBe(true);
});

test("keeps project drop feedback stable and blocks dragging a project into its descendant", async ({
  page,
}, testInfo) => {
  const suffix = `${Date.now()}-${testInfo.workerIndex}`;
  const parent = `Drag parent ${suffix}`;
  const child = `Drag child ${suffix}`;
  const peer = `Drag peer ${suffix}`;
  await page.goto("/");
  await browserHelpers.createProjects(page)([parent, peer]);
  await page.locator(`summary[aria-label="Project menu ${parent}"]`).click();
  await page.getByRole("button", { name: "＋ Add subproject" }).click();
  await page.getByLabel("Project title").fill(child);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await browserHelpers.showProjectDropIndicator(page)(peer, parent, 0.5);
  await expect(
    page
      .locator(`.project-nav-row[data-project-id]`)
      .filter({ has: page.getByRole("link", { name: parent, exact: true }) }),
  ).toHaveClass(/project-drop-inside/);
  await browserHelpers.dragProjectTo(page)(peer, parent, 0.5);
  await expect(
    page.locator(".project-nav-row").filter({ has: page.getByRole("link", { name: peer, exact: true }) }),
  ).toHaveCSS("padding-inline-start", "18px");
  await browserHelpers.dragProjectTo(page)(parent, child, 0.5);
  await expect(
    page.locator(".project-nav-row").filter({ has: page.getByRole("link", { name: parent, exact: true }) }),
  ).toHaveCSS("padding-inline-start", "0px");
  await expect(
    page.locator(".project-nav-row").filter({ has: page.getByRole("link", { name: child, exact: true }) }),
  ).toHaveCSS("padding-inline-start", "18px");
});

test("supports real mouse dragging of project rows", async ({ page }, testInfo) => {
  const suffix = `${Date.now()}-${testInfo.workerIndex}`;
  const first = `Mouse drag first ${suffix}`;
  const second = `Mouse drag second ${suffix}`;
  await page.goto("/");
  await browserHelpers.createProjects(page)([first, second]);
  await browserHelpers.dragProjectWithMouse(page)(second, first, 0.1);
  const rows = async () =>
    page
      .locator(".project-nav-row")
      .evaluateAll((items) => items.map((row) => row.querySelector("a.nav-button")?.textContent?.trim()));
  await expect
    .poll(async () => {
      const order = await rows();
      return order.indexOf(second) < order.indexOf(first);
    })
    .toBe(true);
  await page.reload();
  await expect
    .poll(async () => {
      const order = await rows();
      return order.indexOf(second) < order.indexOf(first);
    })
    .toBe(true);
});

test("nests a project with touch dragging in the mobile sidebar", async ({ page }, testInfo) => {
  const suffix = `${Date.now()}-${testInfo.workerIndex}`;
  const targetTitle = `Touch target ${suffix}`;
  const sourceTitle = `Touch source ${suffix}`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect((await page.request.post("/tools-api/migrate")).ok()).toBe(true);
  const api = createE2eApi(page.request);
  await api.createProject(targetTitle);
  await api.createProject(sourceTitle);
  await page.reload();
  await page.getByRole("button", { name: "Open navigation" }).click();

  const sourceRow = page
    .locator(".project-nav-row")
    .filter({ has: page.getByRole("link", { name: sourceTitle, exact: true }) });
  const targetRow = page
    .locator(".project-nav-row")
    .filter({ has: page.getByRole("link", { name: targetTitle, exact: true }) });
  const sourceLink = sourceRow.getByRole("link", { name: sourceTitle, exact: true });
  const sourceId = await sourceRow.getAttribute("data-project-id");
  const targetId = await targetRow.getAttribute("data-project-id");
  if (!sourceId || !targetId) throw new Error("Project rows must expose their IDs");

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  try {
    await sourceLink.scrollIntoViewIfNeeded();
    const sourceBox = await sourceLink.boundingBox();
    if (!sourceBox || !(await targetRow.boundingBox()))
      throw new Error("Mobile project titles and drop targets must be visible");
    await expect(sourceRow.locator(".project-collapse-leaf")).toBeVisible();
    await expect(sourceRow.locator(".project-collapse-leaf i")).toHaveClass(/fa-file/);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ id: 1, x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 }],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        { id: 1, x: sourceBox.x + sourceBox.width / 2 + 10, y: sourceBox.y + sourceBox.height / 2 },
      ],
    });
    await expect(sourceRow).toHaveClass(/project-dragging/);
    const currentTargetBox = await targetRow.boundingBox();
    if (!currentTargetBox) throw new Error("Mobile project drop target must remain visible");
    const start = {
      x: sourceBox.x + sourceBox.width / 2,
      y: sourceBox.y + sourceBox.height / 2,
    };
    const finish = {
      x: currentTargetBox.x + currentTargetBox.width / 2,
      y: currentTargetBox.y + currentTargetBox.height / 2,
    };
    for (const progress of [0.25, 0.5, 0.75, 1]) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            id: 1,
            x: start.x + (finish.x - start.x) * progress,
            y: start.y + (finish.y - start.y) * progress,
          },
        ],
      });
    }
    await expect(targetRow).toHaveClass(/project-drop-inside/);
    const movedProjectResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${sourceId}/parent`) && response.request().method() === "PATCH",
    );
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const response = await movedProjectResponse;
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({ project: { id: sourceId, parentId: targetId } });
    const listedProjects = (await (await page.request.get("/projects")).json()) as {
      projects: Array<{ id: string; parentId: string | null; isExpanded: boolean }>;
    };
    expect(listedProjects.projects.find((project) => project.id === sourceId)).toMatchObject({
      parentId: targetId,
    });
    expect(listedProjects.projects.find((project) => project.id === targetId)?.isExpanded).toBe(true);
    await expect
      .poll(() => sourceRow.evaluate((row) => getComputedStyle(row).paddingInlineStart))
      .toBe("18px");
    await expect(targetRow).toHaveAttribute("data-project-has-children", "true");
    await expect(targetRow).toHaveAttribute("data-project-expanded", "true");
    const collapseTarget = targetRow.getByRole("button", { name: `Collapse project ${targetTitle}` });
    await expect(collapseTarget).toHaveAttribute("aria-expanded", "true");
    await expect(collapseTarget.locator("i")).toHaveClass(/fa-square-minus/);
    const collapseResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/projects/${targetId}`) && response.request().method() === "PATCH",
    );
    await collapseTarget.click();
    await expect(targetRow.getByRole("button", { name: `Expand project ${targetTitle}` })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(
      targetRow.getByRole("button", { name: `Expand project ${targetTitle}` }).locator("i"),
    ).toHaveClass(/fa-square-plus/);
    const collapseResult = await collapseResponse;
    expect(collapseResult.ok()).toBe(true);
    expect(await collapseResult.json()).toMatchObject({ project: { id: targetId, isExpanded: false } });
    const collapsedProjects = (await (await page.request.get("/projects")).json()) as {
      projects: Array<{ id: string; isExpanded: boolean }>;
    };
    expect(collapsedProjects.projects.find((project) => project.id === targetId)?.isExpanded).toBe(false);
    await expect(sourceRow).toHaveCount(0);
    await page.reload();
    await page.getByRole("button", { name: "Open navigation" }).click();
    const expandedTargetRow = page
      .locator(".project-nav-row")
      .filter({ has: page.getByRole("link", { name: targetTitle, exact: true }) });
    const persistedExpandButton = expandedTargetRow.getByRole("button", {
      name: `Expand project ${targetTitle}`,
    });
    await expect(persistedExpandButton).toHaveAttribute("aria-expanded", "false");
    await persistedExpandButton.click();
    await expect(page.getByRole("link", { name: sourceTitle, exact: true })).toBeVisible();
  } finally {
    await cdp.detach();
  }
});

test("keeps the shared mobile sidebar consistent and closes it after navigation", async ({
  page,
}, testInfo) => {
  const projectTitle = `Shared sidebar project ${Date.now()}-${testInfo.workerIndex}`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await browserHelpers.createProject(page)(projectTitle);

  const sidebar = page.locator("aside.sidebar[aria-label='Navigation']");
  const expectSidebarClosed = async () => {
    await expect(sidebar).not.toHaveClass(/mobile-sidebar-open/);
    await expect(page.getByRole("button", { name: "Open navigation" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  };
  const selectNavigationItem = async (name: string, expectedPath: string) => {
    await expectSidebarClosed();
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(sidebar).toHaveClass(/mobile-sidebar-open/);
    const item =
      name === "Inbox"
        ? sidebar.getByRole("button", { name, exact: true })
        : sidebar.getByRole("link", { name, exact: true });
    await item.evaluate((element: HTMLElement) => element.click());
    await expect(page).toHaveURL(new RegExp(`${expectedPath.replaceAll("/", "\\/")}(?:\\?.*)?$`));
    await expectSidebarClosed();
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(sidebar.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
    await expect(
      sidebar
        .locator(".project-nav-row")
        .filter({ has: page.getByRole("link", { name: projectTitle, exact: true }) })
        .getByLabel(`Project ${projectTitle} has no subprojects`),
    ).toBeVisible();
    await sidebar
      .getByRole("button", { name: "Close navigation" })
      .evaluate((button: HTMLButtonElement) => button.click());
    await expectSidebarClosed();
  };

  await selectNavigationItem("Dates", "/dates");
  await selectNavigationItem("Tools", "/tools");
  await selectNavigationItem("Settings", "/settings");
  await selectNavigationItem("Archived projects", "/archived-projects");
  await selectNavigationItem("Inbox", "/");
});

test("shows project archiving controls when project archiving is enabled", async ({ page }, testInfo) => {
  const projectTitle = `Archivable project ${Date.now()}-${testInfo.workerIndex}`;
  await page.goto("/");
  await browserHelpers.createProject(page)(projectTitle);
  const projectRow = page
    .locator(".project-nav-row")
    .filter({ has: page.getByRole("link", { name: projectTitle, exact: true }) });
  await projectRow.getByLabel(`Project menu ${projectTitle}`).click();
  await expect(projectRow.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Archived projects", exact: true }).click();
  await expect(page).toHaveURL(/\/archived-projects$/);
  await expect(page.getByRole("heading", { name: "Archived projects" })).toBeVisible();
});

test("renaming projects and sections preserves their visual order after reload", async ({ page }) => {
  await page.goto("/");
  const projectNames = [unique("Order project A"), unique("Order project B"), unique("Order project C")];
  for (const name of projectNames) {
    await page.getByRole("button", { name: "Add project" }).click();
    await page.getByLabel("Project title").fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  const renamedProject = `${projectNames[1]} updated`;
  await page.locator(`summary[aria-label="Project menu ${projectNames[1]}"]`).click();
  await page.locator(".project-menu[open]").getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Project title").first().fill(renamedProject);
  await page.getByRole("button", { name: "Save project" }).click();
  await expect(page.getByRole("link", { name: renamedProject, exact: true })).toBeVisible();
  const projectRows = page.locator(".project-nav-row > .nav-button");
  const projectOrder = async () => projectRows.allTextContents();
  const verifyProjectOrder = async () => {
    const names = await projectOrder();
    expect(names.indexOf(renamedProject)).toBeGreaterThan(names.indexOf(projectNames[0]));
    expect(names.indexOf(renamedProject)).toBeLessThan(names.indexOf(projectNames[2]));
  };
  await verifyProjectOrder();
  await page.reload();
  await expect(page.getByRole("link", { name: renamedProject, exact: true })).toBeVisible();
  await verifyProjectOrder();
  const sourceProjectRow = page
    .locator(".project-nav-row")
    .filter({ has: page.getByRole("link", { name: projectNames[2], exact: true }) });
  const targetProjectRow = page
    .locator(".project-nav-row")
    .filter({ has: page.getByRole("link", { name: projectNames[0], exact: true }) });
  await sourceProjectRow.dragTo(targetProjectRow, { targetPosition: { x: 24, y: 1 } });
  await expect
    .poll(async () => {
      const names = await projectOrder();
      return names.indexOf(projectNames[2]) < names.indexOf(projectNames[0]);
    })
    .toBe(true);
  await page.reload();
  await expect(page.getByRole("link", { name: projectNames[2], exact: true })).toBeVisible();
  const persistedProjectNames = await projectOrder();
  expect(persistedProjectNames.indexOf(projectNames[2])).toBeLessThan(
    persistedProjectNames.indexOf(projectNames[0]),
  );

  await page.getByRole("button", { name: "Inbox", exact: true }).click();
  const sectionNames = [unique("Order section A"), unique("Order section B"), unique("Order section C")];
  for (const name of sectionNames) {
    await page.getByRole("button", { name: "Add section" }).click();
    await page.getByLabel("Section title").fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  const renamedSection = `${sectionNames[1]} updated`;
  await page.getByRole("button", { name: `Edit section ${sectionNames[1]}` }).click();
  await page.getByLabel("Section title").last().fill(renamedSection);
  await page.getByRole("button", { name: "Save section" }).click();
  await expect(page.getByRole("heading", { name: renamedSection, exact: true })).toBeVisible();
  const sectionRows = page.locator(".board > section[aria-label^='Section '] h2");
  const verifySectionOrder = async () => {
    const names = await sectionRows.allTextContents();
    expect(names.indexOf(renamedSection)).toBeGreaterThan(names.indexOf(sectionNames[0]));
    expect(names.indexOf(renamedSection)).toBeLessThan(names.indexOf(sectionNames[2]));
  };
  await verifySectionOrder();
  await page.reload();
  await expect(page.getByRole("heading", { name: renamedSection, exact: true })).toBeVisible();
  await verifySectionOrder();
});

test("duplicates, archives, and restores projects", async ({ page }) => {
  await page.goto("/");
  const title = unique("Archive candidate");
  await page.getByRole("button", { name: "Add project" }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  const sourceDescription = unique("Original description");
  await page.getByRole("button", { name: "Add description" }).click();
  await page.getByLabel("Scope description").fill(sourceDescription);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(sourceDescription)).toBeVisible();
  await page.getByRole("link", { name: title, exact: true }).click();
  const taskTitle = unique("Archived task");
  await page.getByRole("button", { name: "Add task Q" }).click();
  await page.getByLabel("New task title").fill(taskTitle);
  await page.getByLabel("Add task project").selectOption({ label: title });
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page.getByRole("button", { name: `Add subtask to ${taskTitle}` }).click();
  const subtaskTitle = unique("Nested archived task");
  await page.getByLabel(`Subtask for ${taskTitle}`).fill(subtaskTitle);
  await page.getByRole("button", { name: "Add subtask", exact: true }).click();
  await page.locator(`summary[aria-label="Project menu ${title}"]`).click();
  await page.getByRole("button", { name: "Duplicate", exact: true }).click();
  const copyTitle = `${title} copy`;
  await expect(page.getByRole("link", { name: copyTitle, exact: true })).toBeVisible();
  await expect(page.locator(".project-menu[open]")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: copyTitle })).toBeVisible();
  await expect(page.getByText(sourceDescription)).toBeVisible();
  await page.getByRole("button", { name: "Edit description" }).click();
  const copiedDescription = unique("Copied description");
  await page.getByLabel("Scope description").fill(copiedDescription);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(copiedDescription)).toBeVisible();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByText(sourceDescription)).toBeVisible();
  await expect(page.getByText(copiedDescription)).toHaveCount(0);
  await page.getByRole("link", { name: copyTitle, exact: true }).click();
  await expect(page.getByText(copiedDescription)).toBeVisible();
  const copiedProjectTasks = page.getByLabel(`${copyTitle} tasks`);
  await expect(copiedProjectTasks).toContainText(taskTitle);
  await expect(copiedProjectTasks).toContainText(subtaskTitle);
  await page.locator(`summary[aria-label="Project menu ${copyTitle}"]`).click();
  await page
    .locator(".project-nav-row")
    .filter({ hasText: copyTitle })
    .getByRole("button", { name: "Archive", exact: true })
    .click();

  await page.getByRole("link", { name: "Archived projects" }).click();
  const archivedProject = page.locator(".archived-project").filter({ hasText: copyTitle });
  await expect(archivedProject).toBeVisible();
  await archivedProject.getByRole("button", { name: "View tasks" }).click();
  await expect(page.getByRole("region", { name: `${copyTitle} tasks` })).toContainText(taskTitle);
  await archivedProject.getByRole("button", { name: "Restore" }).click();
  await expect(archivedProject).not.toBeVisible();
});
