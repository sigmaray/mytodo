import { expect, test } from "./fixtures";

test("authentication routes preserve the session cookie and response contract", async ({
  browser,
}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL as string;
  const context = await browser.newContext({ baseURL });
  try {
    const request = context.request;
    const status = await request.get("/auth/status");
    expect(status.status()).toBe(200);
    expect(await status.json()).toMatchObject({
      accessMode: "password",
      authenticated: false,
      attachmentsEnabled: true,
      projectArchivingEnabled: true,
      user: null,
    });

    const invalidLogin = await request.post("/auth/login", {
      data: { username: "admin", password: "wrong" },
    });
    expect(invalidLogin.status()).toBe(401);
    expect(await invalidLogin.json()).toEqual({ error: "Invalid username or password" });

    const login = await request.post("/auth/login", {
      data: { username: "admin", password: "todoist-e2e-password" },
    });
    expect(login.status()).toBe(200);
    expect(await login.json()).toEqual({ authenticated: true });
    const setCookie = login.headers()["set-cookie"];
    expect(setCookie).toContain("todoist_session=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");

    const authenticatedStatus = await request.get("/auth/status");
    expect(authenticatedStatus.status()).toBe(200);
    expect(await authenticatedStatus.json()).toMatchObject({
      authenticated: true,
      user: { username: "admin", isAdmin: true },
    });
    const features = await request.get("/features");
    expect(features.status()).toBe(200);
    expect(await features.json()).toEqual({ attachmentsEnabled: true, projectArchivingEnabled: true });

    const logout = await request.post("/auth/logout");
    expect(logout.status()).toBe(200);
    expect(await logout.json()).toEqual({ authenticated: false });
    const protectedResponse = await request.get("/tasks");
    expect(protectedResponse.status()).toBe(401);
    expect(await protectedResponse.json()).toEqual({ error: "Authentication required" });
  } finally {
    await context.close();
  }
});

test("task, project, and section routes return stable shapes and preserve hierarchy and order", async ({
  page,
}) => {
  const suffix = Date.now();
  const projectResponse = await page.request.post("/projects", {
    data: { title: `Contract project ${suffix}` },
  });
  expect(projectResponse.status()).toBe(201);
  const projectBody = (await projectResponse.json()) as { project: Record<string, unknown> };
  expect(Object.keys(projectBody.project).sort()).toEqual(
    [
      "archived",
      "createdAt",
      "description",
      "id",
      "isExpanded",
      "lexicalOrder",
      "parentId",
      "title",
      "updatedAt",
    ].sort(),
  );

  const sectionResponse = await page.request.post("/sections", {
    data: { title: `Contract section ${suffix}`, projectId: projectBody.project.id },
  });
  expect(sectionResponse.status()).toBe(201);
  const sectionBody = (await sectionResponse.json()) as { section: { id: string; projectId: string } };
  expect(sectionBody.section.projectId).toBe(projectBody.project.id);

  const parentResponse = await page.request.post("/tasks", {
    data: {
      title: `Contract parent ${suffix}`,
      projectId: projectBody.project.id,
      sectionId: sectionBody.section.id,
    },
  });
  expect(parentResponse.status()).toBe(201);
  const parentBody = (await parentResponse.json()) as { task: Record<string, unknown> & { id: string } };
  expect(Object.keys(parentBody.task).sort()).toEqual(
    [
      "comments",
      "completed",
      "createdAt",
      "description",
      "dueDate",
      "id",
      "labels",
      "lexicalOrder",
      "parentId",
      "projectId",
      "sectionId",
      "title",
      "updatedAt",
    ].sort(),
  );
  expect(parentBody.task).toMatchObject({ completed: false, dueDate: null, labels: [], parentId: null });

  const childResponse = await page.request.post("/tasks", {
    data: {
      title: `Contract child ${suffix}`,
      parentId: parentBody.task.id,
      projectId: projectBody.project.id,
      sectionId: sectionBody.section.id,
    },
  });
  expect(childResponse.status()).toBe(201);
  const childBody = (await childResponse.json()) as { task: { id: string; parentId: string } };
  expect(childBody.task.parentId).toBe(parentBody.task.id);

  const siblingResponse = await page.request.post("/tasks", {
    data: {
      title: `Contract sibling ${suffix}`,
      projectId: projectBody.project.id,
      sectionId: sectionBody.section.id,
    },
  });
  const siblingBody = (await siblingResponse.json()) as { task: { id: string } };
  expect(siblingResponse.status()).toBe(201);
  const moveResponse = await page.request.put(`/tasks/${siblingBody.task.id}/move`, {
    data: {
      parentId: null,
      projectId: projectBody.project.id,
      sectionId: sectionBody.section.id,
      beforeId: parentBody.task.id,
      afterId: null,
    },
  });
  expect(moveResponse.status()).toBe(200);

  const invalidTask = await page.request.post("/tasks", { data: { title: "   " } });
  expect(invalidTask.status()).toBe(400);
  expect(await invalidTask.json()).toMatchObject({ error: expect.any(String) });
  const cycle = await page.request.put(`/tasks/${parentBody.task.id}/move`, {
    data: {
      parentId: childBody.task.id,
      projectId: projectBody.project.id,
      sectionId: null,
      beforeId: null,
      afterId: null,
    },
  });
  expect(cycle.status()).toBe(404);
  expect(await cycle.json()).toMatchObject({ error: expect.any(String) });

  const listResponse = await page.request.get("/tasks");
  expect(listResponse.status()).toBe(200);
  const listBody = (await listResponse.json()) as {
    tasks: Array<{ id: string; lexicalOrder: string }>;
    tree: Array<{ id: string; children: Array<{ id: string; children: Array<unknown> }> }>;
  };
  const siblingOrder = listBody.tasks.find((task) => task.id === siblingBody.task.id)?.lexicalOrder;
  const parentOrder = listBody.tasks.find((task) => task.id === parentBody.task.id)?.lexicalOrder;
  expect(siblingOrder).toBeDefined();
  expect(parentOrder).toBeDefined();
  expect(siblingOrder !== undefined && parentOrder !== undefined && siblingOrder < parentOrder).toBe(true);
  expect(listBody.tree.find((task) => task.id === siblingBody.task.id)).toMatchObject({ children: [] });
  expect(listBody.tree.find((task) => task.id === parentBody.task.id)?.children[0]).toMatchObject({
    id: childBody.task.id,
    children: [],
  });

  const missingProject = await page.request.delete("/projects/missing-project");
  expect(missingProject.status()).toBe(404);
  expect(await missingProject.json()).toEqual({ error: "Project not found" });
});

test("user permissions and tenant boundaries are enforced by normal API routes", async ({
  page,
  browser,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const username = `contract-user-${suffix}`;
  const password = `contract-password-${suffix}`;
  const createdUser = await page.request.post("/users", {
    data: { username, password, isAdmin: false },
  });
  expect(createdUser.status()).toBe(201);
  const createdUserBody = (await createdUser.json()) as { user: Record<string, unknown> };
  expect(Object.keys(createdUserBody.user).sort()).toEqual(["id", "isAdmin", "username"]);
  const administratorTask = await page.request.post("/tasks", { data: { title: `Admin-only ${suffix}` } });
  const administratorTaskId = ((await administratorTask.json()) as { task: { id: string } }).task.id;

  const baseURL = testInfo.project.use.baseURL as string;
  const context = await browser.newContext({ baseURL });
  try {
    const request = context.request;
    const login = await request.post("/auth/login", { data: { username, password } });
    expect(login.status()).toBe(200);
    const users = await request.get("/users");
    expect(users.status()).toBe(403);
    expect(await users.json()).toEqual({ error: "Administrator access required" });
    const forbiddenCreate = await request.post("/users", {
      data: { username: `forbidden-${suffix}`, password },
    });
    expect(forbiddenCreate.status()).toBe(403);

    const foreignProjectTask = await request.post("/tasks", {
      data: { title: "Foreign project reference", projectId: "00000000-0000-4000-8000-000000000099" },
    });
    expect(foreignProjectTask.status()).toBe(404);
    expect(await foreignProjectTask.json()).toEqual({ error: "Project not found" });
    const ownTask = await request.post("/tasks", { data: { title: `User-only ${suffix}` } });
    expect(ownTask.status()).toBe(201);
    const ownTasks = await request.get("/tasks");
    const ownTasksBody = (await ownTasks.json()) as { tasks: Array<{ id: string }> };
    expect(ownTasksBody.tasks.map((task) => task.id)).not.toContain(administratorTaskId);
  } finally {
    await context.close();
    const deleteUser = await page.request.delete(`/users/${createdUserBody.user.id}`);
    expect(deleteUser.status()).toBe(200);
  }
});

test("comment attachments are private, downloadable, and removed with their task", async ({
  page,
  browser,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const username = `attachment-user-${suffix}`;
  const password = `attachment-password-${suffix}`;
  const userResponse = await page.request.post("/users", { data: { username, password } });
  expect(userResponse.status()).toBe(201);
  const user = (await userResponse.json()) as { user: { id: string } };
  const taskResponse = await page.request.post("/tasks", { data: { title: `Attachment owner ${suffix}` } });
  const task = (await taskResponse.json()) as { task: { id: string } };
  expect(taskResponse.status()).toBe(201);

  const missingTaskComment = await page.request.post("/tasks/missing-task/comments", {
    multipart: { body: "No task" },
  });
  expect(missingTaskComment.status()).toBe(404);
  expect(await missingTaskComment.json()).toEqual({ error: "Task not found" });
  const emptyComment = await page.request.post(`/tasks/${task.task.id}/comments`, {
    multipart: { body: "" },
  });
  expect(emptyComment.status()).toBe(400);
  expect(await emptyComment.json()).toMatchObject({ error: expect.any(String) });
  const invalidFile = await page.request.post(`/tasks/${task.task.id}/comments`, {
    multipart: {
      body: "Invalid MIME",
      files: { name: "invalid.txt", mimeType: "invalid", buffer: Buffer.from("bad") },
    },
  });
  expect(invalidFile.status()).toBe(400);
  expect(await invalidFile.json()).toEqual({ error: "Unsupported filename or MIME type" });
  const oversizedFile = await page.request.post(`/tasks/${task.task.id}/comments`, {
    multipart: {
      body: "Too large",
      files: {
        name: "large.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
      },
    },
  });
  expect(oversizedFile.status()).toBe(413);
  expect(await oversizedFile.json()).toEqual({
    error: "Attachment limits exceeded (10 files, 10 MB each, 25 MB total)",
  });

  const commentResponse = await page.request.post(`/tasks/${task.task.id}/comments`, {
    multipart: {
      body: "Contract attachment",
      files: { name: "contract.txt", mimeType: "text/plain", buffer: Buffer.from("private payload") },
    },
  });
  expect(commentResponse.status()).toBe(201);
  const comment = (await commentResponse.json()) as {
    comment: { id: string; body: string; attachments: Array<{ id: string; name: string; size: number }> };
  };
  expect(comment.comment.body).toBe("Contract attachment");
  expect(comment.comment.attachments[0]).toMatchObject({ name: "contract.txt", size: 15 });
  const attachmentId = comment.comment.attachments[0].id;

  const baseURL = testInfo.project.use.baseURL as string;
  const context = await browser.newContext({ baseURL });
  try {
    await context.request.post("/auth/login", { data: { username, password } });
    const hiddenFromOtherUser = await context.request.get(`/attachments/${attachmentId}`);
    expect(hiddenFromOtherUser.status()).toBe(404);
  } finally {
    await context.close();
  }

  const download = await page.request.get(`/attachments/${attachmentId}`);
  expect(download.status()).toBe(200);
  expect(download.headers()["content-type"]).toBe("application/octet-stream");
  expect(download.headers()["content-disposition"]).toContain('filename="contract.txt"');
  expect((await download.body()).toString()).toBe("private payload");

  const deletedTask = await page.request.delete(`/tasks/${task.task.id}`);
  expect(deletedTask.status()).toBe(200);
  expect(await deletedTask.json()).toEqual({ deleted: true });
  const deletedAttachment = await page.request.get(`/attachments/${attachmentId}`);
  expect(deletedAttachment.status()).toBe(404);
  const deleteUser = await page.request.delete(`/users/${user.user.id}`);
  expect(deleteUser.status()).toBe(200);
});

test("account settings and password changes retain their response and session semantics", async ({
  page,
  browser,
}, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const username = `settings-user-${suffix}`;
  const password = `settings-password-${suffix}`;
  const created = await page.request.post("/users", { data: { username, password } });
  expect(created.status()).toBe(201);
  const createdBody = (await created.json()) as { user: { id: string; username: string; isAdmin: boolean } };
  const baseURL = testInfo.project.use.baseURL as string;
  const context = await browser.newContext({ baseURL });

  try {
    const request = context.request;
    const login = await request.post("/auth/login", { data: { username, password } });
    expect(login.status()).toBe(200);

    const settings = await request.get("/settings");
    expect(settings.status()).toBe(200);
    expect(await settings.json()).toMatchObject({
      settings: { confirmDelete: true, accessMode: "password", username },
      currentUser: { id: createdBody.user.id, username, isAdmin: false },
    });

    const changedSettings = await request.put("/settings", { data: { confirmDelete: false } });
    expect(changedSettings.status()).toBe(200);
    expect(await changedSettings.json()).toMatchObject({
      settings: { confirmDelete: false, accessMode: "password", username },
    });
    const invalidSettings = await request.put("/settings", { data: { confirmDelete: "false" } });
    expect(invalidSettings.status()).toBe(400);
    expect(await invalidSettings.json()).toEqual({ error: "Invalid settings" });

    expect(await (await request.get("/auth/status")).json()).toMatchObject({
      authenticated: true,
      user: { id: createdBody.user.id },
    });
    const description = `Inbox description ${suffix}`;
    const savedDescription = await request.put("/inbox/description", { data: { description } });
    const savedDescriptionBody = await savedDescription.json();
    expect(savedDescription.status(), JSON.stringify(savedDescriptionBody)).toBe(200);
    expect(savedDescriptionBody).toEqual({ description });
    expect(await (await request.get("/inbox/description")).json()).toEqual({ description });

    const renamedUsername = `Renamed-${suffix}`;
    const renamedPassword = `renamed-password-${suffix}`;
    const changedAccount = await request.patch("/auth/account", {
      data: { username: renamedUsername, password: renamedPassword },
    });
    expect(changedAccount.status()).toBe(200);
    expect(await changedAccount.json()).toEqual({
      user: { id: createdBody.user.id, username: renamedUsername.toLowerCase(), isAdmin: false },
    });
    const revokedSession = await request.get("/settings");
    expect(revokedSession.status()).toBe(401);
    expect(await revokedSession.json()).toEqual({ error: "Authentication required" });

    const oldCredentials = await request.post("/auth/login", { data: { username, password } });
    expect(oldCredentials.status()).toBe(401);
    const newCredentials = await request.post("/auth/login", {
      data: { username: renamedUsername, password: renamedPassword },
    });
    expect(newCredentials.status()).toBe(200);
    expect(await newCredentials.json()).toEqual({ authenticated: true });
  } finally {
    await context.close();
    const deleted = await page.request.delete(`/users/${createdBody.user.id}`);
    expect(deleted.status()).toBe(200);
  }
});

test("project and section updates, ordering, moves, and validation errors are stable", async ({ page }) => {
  const suffix = Date.now();
  /** Creates a root project and returns its stable ID and lexical position. */
  const createProject = async (title: string) => {
    const response = await page.request.post("/projects", { data: { title: `${title} ${suffix}` } });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { project: { id: string; lexicalOrder: string } }).project;
  };
  const first = await createProject("Contract first");
  const second = await createProject("Contract second");
  const third = await createProject("Contract third");

  const updatedProject = await page.request.patch(`/projects/${first.id}`, {
    data: { title: `Updated project ${suffix}`, description: "Updated through API", isExpanded: false },
  });
  expect(updatedProject.status()).toBe(200);
  expect(await updatedProject.json()).toMatchObject({
    project: {
      id: first.id,
      title: `Updated project ${suffix}`,
      description: "Updated through API",
      isExpanded: false,
    },
  });
  const invalidProjectPatch = await page.request.patch(`/projects/${first.id}`, { data: { title: " " } });
  expect(invalidProjectPatch.status()).toBe(400);
  expect(await invalidProjectPatch.json()).toEqual({ error: "Invalid project patch" });
  const invalidProjectMove = await page.request.patch(`/projects/${first.id}/parent`, {
    data: { parentId: 42 },
  });
  expect(invalidProjectMove.status()).toBe(400);
  expect(await invalidProjectMove.json()).toEqual({ error: "Invalid project parent" });

  const movedProject = await page.request.patch(`/projects/${first.id}/parent`, {
    data: { parentId: second.id },
  });
  expect(movedProject.status()).toBe(200);
  expect(await movedProject.json()).toMatchObject({ project: { id: first.id, parentId: second.id } });
  const selfParent = await page.request.patch(`/projects/${first.id}/parent`, {
    data: { parentId: first.id },
  });
  expect(selfParent.status()).toBe(404);
  const projectCycle = await page.request.patch(`/projects/${second.id}/parent`, {
    data: { parentId: first.id },
  });
  expect(projectCycle.status()).toBe(404);
  expect(await projectCycle.json()).toMatchObject({ error: expect.any(String) });

  const reorderedProject = await page.request.patch(`/projects/${third.id}/order`, {
    data: { beforeId: second.id, afterId: null },
  });
  expect(reorderedProject.status()).toBe(200);
  expect(
    ((await reorderedProject.json()) as { project: { lexicalOrder: string } }).project.lexicalOrder,
  ).toBeDefined();
  const invalidProjectOrder = await page.request.patch(`/projects/${third.id}/order`, {
    data: { beforeId: null },
  });
  expect(invalidProjectOrder.status()).toBe(400);

  const firstSectionResponse = await page.request.post("/sections", {
    data: { title: `First section ${suffix}`, projectId: second.id },
  });
  const secondSectionResponse = await page.request.post("/sections", {
    data: { title: `Second section ${suffix}`, projectId: second.id },
  });
  expect(firstSectionResponse.status()).toBe(201);
  expect(secondSectionResponse.status()).toBe(201);
  const firstSection = (await firstSectionResponse.json()) as { section: { id: string; title: string } };
  const secondSection = (await secondSectionResponse.json()) as {
    section: { id: string; lexicalOrder: string };
  };

  const updatedSection = await page.request.patch(`/sections/${firstSection.section.id}`, {
    data: { title: `Renamed section ${suffix}` },
  });
  expect(updatedSection.status()).toBe(200);
  expect(await updatedSection.json()).toMatchObject({
    section: { id: firstSection.section.id, title: `Renamed section ${suffix}` },
  });
  const reorderedSection = await page.request.patch(`/sections/${secondSection.section.id}/order`, {
    data: { beforeId: firstSection.section.id, afterId: null },
  });
  expect(reorderedSection.status()).toBe(200);
  const sectionList = await page.request.get("/sections");
  const sectionListBody = (await sectionList.json()) as {
    sections: Array<{ id: string; lexicalOrder: string }>;
  };
  const reorderedSectionOrder = sectionListBody.sections.find(
    (section) => section.id === secondSection.section.id,
  )?.lexicalOrder;
  const firstSectionOrder = sectionListBody.sections.find(
    (section) => section.id === firstSection.section.id,
  )?.lexicalOrder;
  expect(reorderedSectionOrder).toBeDefined();
  expect(firstSectionOrder).toBeDefined();
  expect(
    reorderedSectionOrder !== undefined &&
      firstSectionOrder !== undefined &&
      reorderedSectionOrder < firstSectionOrder,
  ).toBe(true);

  const invalidSection = await page.request.post("/sections", {
    data: { title: "Bad section", projectId: "missing-project" },
  });
  expect(invalidSection.status()).toBe(404);
  expect(await invalidSection.json()).toEqual({ error: "Project not found" });
  const crossProjectSectionTask = await page.request.post("/tasks", {
    data: { title: "Invalid section assignment", projectId: third.id, sectionId: firstSection.section.id },
  });
  expect(crossProjectSectionTask.status()).toBe(400);
  expect(await crossProjectSectionTask.json()).toEqual({ error: "Section does not belong to project" });
});
