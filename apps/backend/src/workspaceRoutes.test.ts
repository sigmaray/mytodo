import { afterEach, describe, expect, it } from "vitest";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("cross-resource workspace routes", () => {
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
});
