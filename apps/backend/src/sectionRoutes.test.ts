import { afterEach, describe, expect, it } from "vitest";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("section routes", () => {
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
});

describe("section ordering", () => {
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
