import { createE2eApi } from "./api";
import { expect, test } from "./fixtures";

test("PostgreSQL preserves task tree, concurrent comments, and tenant links", async ({ page }, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now()}`;
  const api = createE2eApi(page.request);
  let otherUserId: string | undefined;
  try {
    const parent = await api.createTask(`Cycle parent ${suffix}`);
    const child = await api.createTask(`Cycle child ${suffix}`, { parentId: parent.id });
    const cycleResponse = await page.request.put(`/tasks/${parent.id}/move`, {
      data: { parentId: child.id, projectId: null, sectionId: null, beforeId: null, afterId: null },
    });
    expect(cycleResponse.status()).toBe(404);

    const [firstComment, secondComment] = await Promise.all([
      page.request.post(`/tasks/${parent.id}/comments`, {
        multipart: {
          body: "First",
          files: { name: "first.txt", mimeType: "text/plain", buffer: Buffer.from("one") },
        },
      }),
      page.request.post(`/tasks/${parent.id}/comments`, {
        multipart: {
          body: "Second",
          files: { name: "second.txt", mimeType: "text/plain", buffer: Buffer.from("two") },
        },
      }),
    ]);
    expect(firstComment.status()).toBe(201);
    expect(secondComment.status()).toBe(201);
    const tasksResponse = await page.request.get("/tasks");
    const tasksBody = (await tasksResponse.json()) as {
      tasks: Array<{ id: string; comments: Array<{ body: string }> }>;
    };
    expect(
      tasksBody.tasks
        .find((task) => task.id === parent.id)
        ?.comments.map((comment) => comment.body)
        .toSorted(),
    ).toEqual(["First", "Second"]);
    const toolMigration = await page.request.post("/tools-api/migrate");
    expect(toolMigration.ok()).toBe(true);
    const afterMigration = await page.request.get("/tasks");
    const afterMigrationBody = (await afterMigration.json()) as {
      tasks: Array<{ id: string; comments: Array<{ body: string }> }>;
    };
    expect(
      afterMigrationBody.tasks
        .find((task) => task.id === parent.id)
        ?.comments.map((comment) => comment.body)
        .toSorted(),
    ).toEqual(["First", "Second"]);

    const project = await api.createProject(`Transactional delete ${suffix}`);
    const section = await api.createSection(`Transactional section ${suffix}`, project.id);
    const projectTask = await api.createTask(`Transactional task ${suffix}`, {
      projectId: project.id,
      sectionId: section.id,
    });
    const deleteProjectResponse = await page.request.delete(`/projects/${project.id}`);
    expect(deleteProjectResponse.ok()).toBe(true);
    const afterProjectDelete = await page.request.get("/tasks");
    const afterProjectDeleteBody = (await afterProjectDelete.json()) as {
      tasks: Array<{ id: string }>;
    };
    expect(afterProjectDeleteBody.tasks.some((task) => task.id === projectTask.id)).toBe(false);

    const adminProjectResponse = await page.request.post("/projects", {
      data: { title: `Foreign project ${suffix}` },
    });
    const adminProject = ((await adminProjectResponse.json()) as { project: { id: string } }).project;
    const otherUserName = `integrity-${suffix}`;
    const otherUserResponse = await page.request.post("/users", {
      data: { username: otherUserName, password: `integrity-password-${suffix}` },
    });
    expect(otherUserResponse.status()).toBe(201);
    otherUserId = ((await otherUserResponse.json()) as { user: { id: string } }).user.id;
    const invalidInsert = await page.request.post("/tools-api/query", {
      data: {
        sql: `INSERT INTO tasks (id, user_id, title, completed, parent_id, project_id, section_id, lexical_order) VALUES ('cross-user-${suffix}', '${otherUserId}', 'invalid cross-user task', false, NULL, '${adminProject.id}', NULL, 'U')`,
      },
    });
    expect(invalidInsert.status()).toBe(500);
  } finally {
    if (otherUserId !== undefined) await page.request.delete(`/users/${otherUserId}`);
  }
});
