import { afterEach, describe, expect, it } from "vitest";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("project routes", () => {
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
});

describe("project ordering and hierarchy", () => {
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
