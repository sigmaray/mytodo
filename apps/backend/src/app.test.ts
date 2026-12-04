import { afterEach, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { createApp } from "./app";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("API documentation", () => {
  it.each(["development", "test"])("serves documentation in %s mode", async (mode) => {
    const app = createApp(undefined, { mode });
    const specification = await app.request("/openapi.json");
    const documentation = await app.request("/docs");

    expect(specification.status).toBe(200);
    expect(documentation.status).toBe(200);
  });

  it("does not serve documentation in production mode", async () => {
    const app = createApp(undefined, { mode: "production" });

    expect((await app.request("/openapi.json")).status).toBe(404);
    expect((await app.request("/docs")).status).toBe(404);
  });

  it("serves an OpenAPI document and Swagger UI without authentication", async () => {
    const agent = await createTestAgent();
    const specification = await agent.get("/openapi.json").expect(200);
    const documentation = await agent.get("/docs").expect(200);

    expect(specification.body.openapi).toBe("3.0.3");
    expect(
      specification.body.paths["/tasks/{id}/move"].put.requestBody.content["application/json"].schema
        .properties,
    ).toHaveProperty("beforeId");
    expect(
      specification.body.paths["/tasks"].post.requestBody.content["application/json"].schema.properties,
    ).toHaveProperty("title");
    expect(specification.body.paths["/tasks/{id}/comments"].post.requestBody.content).toHaveProperty(
      "multipart/form-data",
    );
    expect(specification.body.components.securitySchemes.sessionCookie.in).toBe("cookie");
    expect(specification.body.components.securitySchemes.sessionCookie.name).toBe("todoist_session");
    expect(
      specification.body.paths["/tasks"].get.responses["200"].content["application/json"].schema.properties
        .tasks.items,
    ).toBeDefined();
    expect(
      specification.body.paths["/tasks"].get.responses["200"].content["application/json"].schema.properties
        .tree.items.$ref,
    ).toBe("#/components/schemas/TaskNode");
    expect(specification.body.components.schemas.TaskNode.properties.children.items.$ref).toBe(
      "#/components/schemas/TaskNode",
    );
    expect(
      specification.body.paths["/tasks/{id}"].patch.responses["200"].content["application/json"].schema
        .properties.task.properties.dueDate,
    ).toBeDefined();
    expect(
      specification.body.paths["/tasks/{id}"].patch.responses["400"].content["application/json"].schema
        .properties.error.type,
    ).toBe("string");
    expect(
      specification.body.paths["/auth/login"].post.responses["200"].content["application/json"].schema
        .properties.authenticated.enum,
    ).toEqual([true]);
    expect(specification.body.paths["/auth/login"].post.responses["200"].headers["Set-Cookie"]).toBeDefined();
    expect(
      specification.body.paths["/tasks"].get.responses["401"].content["application/json"].schema,
    ).toMatchObject({
      properties: { error: { type: "string" } },
    });
    expect(specification.body.paths["/tasks"].get.responses["503"]).toBeDefined();
    expect(documentation.text).toContain("SwaggerUIBundle");
    expect(documentation.text).toContain("/openapi.json");
  });

  it("keeps the checked-in OpenAPI artifact synchronized with the live document", async () => {
    const app = createApp(undefined, { mode: "development" });
    const response = await app.request("/openapi.json");
    const artifact = JSON.parse(await readFile(new URL("../openapi.json", import.meta.url), "utf8"));

    expect(await response.json()).toEqual(artifact);
  });

  it("documents every registered API route except documentation pages", async () => {
    const app = createApp(undefined, {
      databaseUrl: "postgres://todoist:todoist@127.0.0.1:1/openapi-route-check",
      playwrightApiEnabled: true,
    });
    const response = await app.request("/openapi.json");
    const { paths } = (await response.json()) as {
      paths: Record<
        string,
        Record<
          string,
          {
            requestBody?: { content: Record<string, unknown> };
            parameters?: Array<{ schema: { enum: Array<string> } }>;
          }
        >
      >;
    };
    const documentedOperations = Object.entries(paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`),
    );
    const intentionallyUndocumentedRoutes = ["GET /docs", "GET /openapi.json"];
    const registeredOperations = app.routes
      .filter(({ method, path }) => {
        if (method === "ALL") return false;
        const openApiPath = path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
        return !intentionallyUndocumentedRoutes.includes(`${method} ${openApiPath}`);
      })
      .map(({ method, path }) => `${method} ${path.replace(/:([A-Za-z0-9_]+)/g, "{$1}")}`);

    expect(response.status).toBe(200);
    expect([...new Set(documentedOperations)].sort()).toEqual([...new Set(registeredOperations)].sort());
    expect(paths["/api/playwright/entities/{entity}"].post.requestBody?.content).toHaveProperty(
      "multipart/form-data",
    );
    expect(paths["/api/playwright/tables/{table}"].delete.parameters?.[0]?.schema.enum).toEqual([
      "tasks",
      "task_comments",
      "sections",
      "projects",
    ]);
  });
});

describe("POST /tasks", () => {
  it("creates a task", async () => {
    const response = await (await createTestAgent()).post("/tasks").send({ title: "Ship MVP" }).expect(201);

    expect(response.body.task).toMatchObject({
      title: "Ship MVP",
      completed: false,
      parentId: null,
    });
    expect(response.body.task.id).toEqual(expect.any(String));
    expect(response.body.task.lexicalOrder).toEqual(expect.any(String));
  });

  it("updates and deletes a task", async () => {
    const agent = await createTestAgent();
    const createResponse = await agent.post("/tasks").send({ title: "Draft title" }).expect(201);
    const id = createResponse.body.task.id;

    await agent.patch(`/tasks/${id}`).send({ title: "Final title" }).expect(200);
    const listResponse = await agent.get("/tasks").expect(200);

    expect(listResponse.body.tasks[0].title).toBe("Final title");

    await agent.delete(`/tasks/${id}`).expect(200);
    const emptyResponse = await agent.get("/tasks").expect(200);

    expect(emptyResponse.body.tasks).toEqual([]);
  });

  it("creates projects, inbox sections, and moves tasks between them", async () => {
    const agent = await createTestAgent();
    const projectResponse = await agent.post("/projects").send({ title: "Roadmap" }).expect(201);
    const sectionResponse = await agent.post("/sections").send({ title: "Later" }).expect(201);
    const taskResponse = await agent.post("/tasks").send({ title: "Sort inbox" }).expect(201);

    await agent
      .put(`/tasks/${taskResponse.body.task.id}/move`)
      .send({
        parentId: null,
        projectId: projectResponse.body.project.id,
        sectionId: null,
        beforeId: null,
        afterId: null,
      })
      .expect(200);

    const projectTasks = await agent.get("/tasks").expect(200);

    expect(projectTasks.body.tasks[0]).toMatchObject({
      title: "Sort inbox",
      projectId: projectResponse.body.project.id,
      sectionId: null,
    });

    await agent
      .put(`/tasks/${taskResponse.body.task.id}/move`)
      .send({
        parentId: null,
        projectId: null,
        sectionId: sectionResponse.body.section.id,
        beforeId: null,
        afterId: null,
      })
      .expect(200);

    const sectionTasks = await agent.get("/tasks").expect(200);

    expect(sectionTasks.body.tasks[0]).toMatchObject({
      projectId: null,
      sectionId: sectionResponse.body.section.id,
    });
  });

  it("rejects assigning a task to a section from a different project", async () => {
    const agent = await createTestAgent();
    const projectA = (await agent.post("/projects").send({ title: "A" }).expect(201)).body.project;
    const projectB = (await agent.post("/projects").send({ title: "B" }).expect(201)).body.project;
    const section = (
      await agent.post("/sections").send({ title: "Section", projectId: projectA.id }).expect(201)
    ).body.section;
    await agent
      .post("/tasks")
      .send({ title: "Mismatch", projectId: projectB.id, sectionId: section.id })
      .expect(400);

    const task = (
      await agent
        .post("/tasks")
        .send({ title: "Task", projectId: projectA.id, sectionId: section.id })
        .expect(201)
    ).body.task;
    await agent
      .put(`/tasks/${task.id}/move`)
      .send({ parentId: null, projectId: projectB.id, sectionId: section.id, beforeId: null, afterId: null })
      .expect(400);
  });

  it("rejects moving a task into itself or one of its descendants", async () => {
    const agent = await createTestAgent();
    const parent = (await agent.post("/tasks").send({ title: "Parent" }).expect(201)).body.task;
    const child = (await agent.post("/tasks").send({ title: "Child", parentId: parent.id }).expect(201)).body
      .task;
    const payload = { parentId: child.id, projectId: null, sectionId: null, beforeId: null, afterId: null };

    await agent.put(`/tasks/${parent.id}/move`).send(payload).expect(404);
    await agent
      .put(`/tasks/${parent.id}/move`)
      .send({ ...payload, parentId: parent.id })
      .expect(404);
    const listed = await agent.get("/tasks").expect(200);
    expect(listed.body.tasks[0]).toMatchObject({ id: parent.id, parentId: null });
    expect(listed.body.tree[0].children[0]).toMatchObject({ id: child.id, parentId: parent.id });
  });

  it("updates and deletes sections without deleting tasks", async () => {
    const agent = await createTestAgent();
    const sectionResponse = await agent.post("/sections").send({ title: "Later" }).expect(201);
    const taskResponse = await agent
      .post("/tasks")
      .send({ title: "Keep me", sectionId: sectionResponse.body.section.id })
      .expect(201);

    await agent.patch(`/sections/${sectionResponse.body.section.id}`).send({ title: "Soon" }).expect(200);

    const sections = await agent.get("/sections").expect(200);

    expect(sections.body.sections[0]).toMatchObject({ title: "Soon" });

    await agent.delete(`/sections/${sectionResponse.body.section.id}`).expect(200);

    const tasks = await agent.get("/tasks").expect(200);

    expect(tasks.body.tasks[0]).toMatchObject({
      id: taskResponse.body.task.id,
      title: "Keep me",
      sectionId: null,
      parentId: null,
    });
  });

  it("updates and deletes projects, cascading to their sections and tasks", async () => {
    const agent = await createTestAgent();
    const projectResponse = await agent.post("/projects").send({ title: "Roadmap" }).expect(201);
    const projectId = projectResponse.body.project.id;
    const sectionResponse = await agent.post("/sections").send({ title: "Later", projectId }).expect(201);
    const sectionTaskResponse = await agent
      .post("/tasks")
      .send({ title: "In section", projectId, sectionId: sectionResponse.body.section.id })
      .expect(201);
    await agent
      .post("/tasks")
      .send({
        title: "Subtask",
        parentId: sectionTaskResponse.body.task.id,
        projectId,
        sectionId: sectionResponse.body.section.id,
      })
      .expect(201);

    await agent
      .patch(`/projects/${projectId}`)
      .send({ title: "Roadmap 2", description: "Project notes" })
      .expect(200);

    const renamed = await agent.get("/projects").expect(200);

    expect(renamed.body.projects[0]).toMatchObject({
      id: projectId,
      title: "Roadmap 2",
      description: "Project notes",
    });

    await agent.delete(`/projects/${projectId}`).expect(200);

    const projects = await agent.get("/projects").expect(200);
    const sections = await agent.get("/sections").expect(200);
    const tasks = await agent.get("/tasks").expect(200);

    expect(projects.body.projects).toEqual([]);
    expect(sections.body.sections).toEqual([]);
    expect(tasks.body.tasks).toEqual([]);
    expect(tasks.body.tree).toEqual([]);
  });

  it("duplicates project descriptions independently and remaps sections and task hierarchy", async () => {
    const agent = await createTestAgent();
    const source = (await agent.post("/projects").send({ title: "Source" }).expect(201)).body.project;
    await agent.patch(`/projects/${source.id}`).send({ description: "Original notes" }).expect(200);
    const section = (
      await agent.post("/sections").send({ title: "Milestone", projectId: source.id }).expect(201)
    ).body.section;
    const parent = (
      await agent
        .post("/tasks")
        .send({ title: "Parent", projectId: source.id, sectionId: section.id })
        .expect(201)
    ).body.task;
    await agent
      .post("/tasks")
      .send({ title: "Child", projectId: source.id, sectionId: section.id, parentId: parent.id })
      .expect(201);

    const copy = (await agent.post(`/projects/${source.id}/duplicate`).expect(201)).body.project;
    expect(copy.id).not.toBe(source.id);
    expect(copy).toMatchObject({ description: "Original notes", archived: false });
    const projectsAfterCopy = await agent.get("/projects").expect(200);
    expect(projectsAfterCopy.body.projects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: source.id, description: "Original notes" }),
        expect.objectContaining({ id: copy.id, description: "Original notes" }),
      ]),
    );

    await agent.patch(`/projects/${copy.id}`).send({ description: "Copy notes only" }).expect(200);
    const projectsAfterEdit = await agent.get("/projects").expect(200);
    expect(projectsAfterEdit.body.projects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: source.id, description: "Original notes" }),
        expect.objectContaining({ id: copy.id, description: "Copy notes only" }),
      ]),
    );

    const sections = await agent.get("/sections").expect(200);
    const copiedSection = sections.body.sections.find(
      (item: { projectId: string }) => item.projectId === copy.id,
    );
    expect(copiedSection).toMatchObject({ title: "Milestone" });
    expect(copiedSection.id).not.toBe(section.id);
    const tasks = await agent.get("/tasks").expect(200);
    const copiedParent = tasks.body.tasks.find(
      (item: { projectId: string; parentId: string | null }) =>
        item.projectId === copy.id && item.parentId === null,
    );
    const copiedChild = tasks.body.tasks.find(
      (item: { projectId: string; parentId: string | null }) =>
        item.projectId === copy.id && item.parentId !== null,
    );
    expect(copiedParent).toMatchObject({ title: "Parent", sectionId: copiedSection.id });
    expect(copiedChild).toMatchObject({
      title: "Child",
      sectionId: copiedSection.id,
      parentId: copiedParent.id,
    });
    expect(copiedParent.id).not.toBe(parent.id);
  });

  it("returns 404 for unknown projects", async () => {
    const agent = await createTestAgent();

    await agent.patch("/projects/missing").send({ title: "Nope" }).expect(404);
    await agent.delete("/projects/missing").expect(404);
  });

  it("disables project archiving by default in features and the API", async () => {
    const agent = await createTestAgent();
    const project = (await agent.post("/projects").send({ title: "Plan" }).expect(201)).body.project as {
      id: string;
    };
    await agent
      .get("/features")
      .expect(200)
      .expect(({ body }) => expect(body.projectArchivingEnabled).toBe(false));
    await agent.patch(`/projects/${project.id}/archive`).send({ archived: true }).expect(503);
  });

  it("persists task details and supports archiving and duplicating projects", async () => {
    const agent = await createTestAgent({ projectArchivingEnabled: true });
    const project = (await agent.post("/projects").send({ title: "Plan" }).expect(201)).body.project as {
      id: string;
    };
    const task = (await agent.post("/tasks").send({ title: "Draft", projectId: project.id }).expect(201)).body
      .task as { id: string };
    await agent
      .patch(`/tasks/${task.id}`)
      .send({
        description: "Details",
        dueDate: "2026-11-01",
        labels: ["work"],
        comments: [{ id: "c1", body: "First comment", createdAt: new Date().toISOString() }],
      })
      .expect(200);
    await agent.patch(`/projects/${project.id}/archive`).send({ archived: true }).expect(200);
    const duplicate = await agent.post(`/projects/${project.id}/duplicate`).expect(201);
    const projects = await agent.get("/projects").expect(200);
    const tasks = await agent.get("/tasks").expect(200);
    expect(projects.body.projects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: project.id, archived: true }),
        expect.objectContaining({ id: duplicate.body.project.id, title: "Plan copy" }),
      ]),
    );
    expect(tasks.body.tasks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          description: "Details",
          dueDate: "2026-11-01",
          labels: ["work"],
          comments: [expect.objectContaining({ body: "First comment" })],
        }),
      ]),
    );
  });

  it("assigns comment IDs and creation times on the server while preserving existing IDs", async () => {
    const agent = await createTestAgent();
    const task = (await agent.post("/tasks").send({ title: "Comment IDs" }).expect(201)).body.task;
    const created = await agent
      .patch(`/tasks/${task.id}`)
      .send({ comments: [{ id: "client-generated-id", body: "First" }] })
      .expect(200);
    const firstComment = created.body.task.comments[0];
    expect(firstComment.id).not.toBe("client-generated-id");
    expect(firstComment.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(firstComment.createdAt).toEqual(expect.any(String));

    const edited = await agent
      .patch(`/tasks/${task.id}`)
      .send({ comments: [{ id: firstComment.id, body: "Edited", createdAt: "2000-01-01T00:00:00.000Z" }] })
      .expect(200);
    expect(edited.body.task.comments[0]).toMatchObject({
      id: firstComment.id,
      body: "Edited",
      createdAt: firstComment.createdAt,
    });
  });

  it("reorders tasks with beforeId and afterId", async () => {
    const agent = await createTestAgent();
    const create = async (title: string) =>
      (await agent.post("/tasks").send({ title }).expect(201)).body.task as { id: string };

    const first = await create("First");
    const second = await create("Second");
    const third = await create("Third");

    await agent
      .put(`/tasks/${third.id}/move`)
      .send({ parentId: null, projectId: null, sectionId: null, beforeId: first.id, afterId: null })
      .expect(200);

    const reordered = await agent.get("/tasks").expect(200);

    expect(reordered.body.tree.map((task: { id: string }) => task.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ]);

    await agent
      .put(`/tasks/${third.id}/move`)
      .send({ parentId: null, projectId: null, sectionId: null, beforeId: null, afterId: second.id })
      .expect(200);

    const finalOrder = await agent.get("/tasks").expect(200);

    expect(finalOrder.body.tree.map((task: { id: string }) => task.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
  });
});

describe("PATCH /projects/:id/order", () => {
  it("persists the requested project order", async () => {
    const agent = await createTestAgent();
    const created = await Promise.all(
      ["First", "Second", "Third"].map((title) => agent.post("/projects").send({ title }).expect(201)),
    );
    const [first, second, third] = created.map((response) => response.body.project);

    await agent.patch(`/projects/${third.id}/order`).send({ beforeId: first.id, afterId: null }).expect(200);
    const listed = await agent.get("/projects").expect(200);

    expect(listed.body.projects.map((project: { id: string }) => project.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ]);
  });
});

describe("project hierarchy", () => {
  it("persists a project's expanded state", async () => {
    const agent = await createTestAgent();
    const project = (await agent.post("/projects").send({ title: "Tree" }).expect(201)).body.project as {
      id: string;
      isExpanded: boolean;
    };

    expect(project.isExpanded).toBe(true);
    await agent.patch(`/projects/${project.id}`).send({ isExpanded: false }).expect(200);
    const listed = await agent.get("/projects").expect(200);
    expect(listed.body.projects.find((item: { id: string }) => item.id === project.id).isExpanded).toBe(
      false,
    );
  });

  it("creates subprojects, moves projects across levels, and rejects cycles", async () => {
    const agent = await createTestAgent();
    const root = (await agent.post("/projects").send({ title: "Root" }).expect(201)).body.project;
    const child = (await agent.post("/projects").send({ title: "Child", parentId: root.id }).expect(201)).body
      .project;
    const secondChild = (
      await agent.post("/projects").send({ title: "Second child", parentId: root.id }).expect(201)
    ).body.project;
    const grandchild = (
      await agent.post("/projects").send({ title: "Grandchild", parentId: child.id }).expect(201)
    ).body.project;
    expect(child.parentId).toBe(root.id);
    await agent
      .patch(`/projects/${secondChild.id}/order`)
      .send({ beforeId: child.id, afterId: null })
      .expect(200);
    const orderedChildren = (await agent.get("/projects").expect(200)).body.projects
      .filter((project: { parentId: string | null }) => project.parentId === root.id)
      .sort((left: { lexicalOrder: string }, right: { lexicalOrder: string }) =>
        left.lexicalOrder.localeCompare(right.lexicalOrder),
      );
    expect(orderedChildren.map((project: { id: string }) => project.id)).toEqual([secondChild.id, child.id]);
    await agent.patch(`/projects/${grandchild.id}/parent`).send({ parentId: null }).expect(200);
    await agent.patch(`/projects/${root.id}/parent`).send({ parentId: child.id }).expect(404);
    await agent.delete(`/projects/${root.id}`).expect(200);
    const listed = await agent.get("/projects").expect(200);
    expect(
      listed.body.projects.find((project: { id: string }) => project.id === grandchild.id).parentId,
    ).toBeNull();
    expect(
      listed.body.projects.find((project: { id: string }) => project.id === child.id).parentId,
    ).toBeNull();
  });
});

describe("PATCH /sections/:id/order", () => {
  it("persists the requested section order within its scope", async () => {
    const agent = await createTestAgent();
    const created = await Promise.all(
      ["First", "Second", "Third"].map((title) => agent.post("/sections").send({ title }).expect(201)),
    );
    const [first, second, third] = created.map((response) => response.body.section);
    await agent.patch(`/sections/${third.id}/order`).send({ beforeId: first.id, afterId: null }).expect(200);
    const listed = await agent.get("/sections").expect(200);
    expect(listed.body.sections.map((section: { id: string }) => section.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ]);
  });
});
