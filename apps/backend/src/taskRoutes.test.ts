import { afterEach, describe, expect, it } from "vitest";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("task routes", () => {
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
});
