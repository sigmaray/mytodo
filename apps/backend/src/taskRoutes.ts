import { buildTaskTree } from "@todoist-clone/domain";
import type { AppHono, RepositoryForUser } from "./appTypes";
import { createTaskSchema } from "./appSchemas";
import { moveTaskSchema, patchTaskSchema } from "./resourceSchemas";

/** Registers HTTP adapters for task listing, creation, updates, and moves.
 * @param app Authenticated Hono application.
 * @param repositoryFor Creates a repository scoped to a user ID.
 * @param parseJson Parses a request body as JSON.
 * @param attachmentStorageAvailable Controls attachment cleanup during task updates.
 * @param removeAttachments Removes attachment files no longer referenced by comments.
 * @returns No value.
 */
export const registerTaskRoutes = (
  app: AppHono,
  repositoryFor: RepositoryForUser,
  parseJson: (request: Request) => Promise<unknown>,
  attachmentStorageAvailable: boolean,
  removeAttachments: (ids: Array<string>) => Promise<unknown>,
): void => {
  /** Return the flat task list together with the tree built by the domain function. */
  app.get("/tasks", async (context) => {
    const tasks = await repositoryFor(context.get("userId")).list();

    return context.json({ tasks, tree: buildTaskTree(tasks) });
  });

  /** Return projects and sections as separate collections for workspace loading. */
  app.post("/tasks", async (context) => {
    /** Validate the parent, project, and section references against the current user's data. */
    const result = createTaskSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid task payload" }, 400);
    }

    const taskRepository = repositoryFor(context.get("userId"));
    if (
      result.data.parentId !== null &&
      !(await taskRepository.list()).some((task) => task.id === result.data.parentId)
    )
      return context.json({ error: "Parent task not found" }, 404);
    if (
      result.data.projectId !== null &&
      !(await taskRepository.listProjects()).some((project) => project.id === result.data.projectId)
    )
      return context.json({ error: "Project not found" }, 404);
    if (
      result.data.sectionId !== null &&
      !(await taskRepository.listSections()).some((section) => section.id === result.data.sectionId)
    )
      return context.json({ error: "Section not found" }, 404);
    if (
      result.data.sectionId !== null &&
      (await taskRepository.listSections()).find((section) => section.id === result.data.sectionId)
        ?.projectId !== result.data.projectId
    )
      return context.json({ error: "Section does not belong to project" }, 400);

    const task = await taskRepository.create(
      result.data.title,
      result.data.parentId,
      result.data.projectId,
      result.data.sectionId,
    );

    return context.json({ task }, 201);
  });

  app.patch("/tasks/:id", async (context) => {
    /** Keep the previous task to validate relationships and clean up removed attachments. */
    const result = patchTaskSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid task patch" }, 400);
    }

    const taskRepository = repositoryFor(context.get("userId"));
    const previous = (await taskRepository.list()).find((item) => item.id === context.req.param("id"));
    const nextProjectId = result.data.projectId === undefined ? previous?.projectId : result.data.projectId;
    const nextSectionId = result.data.sectionId === undefined ? previous?.sectionId : result.data.sectionId;
    if (
      nextSectionId !== null &&
      nextSectionId !== undefined &&
      (await taskRepository.listSections()).find((section) => section.id === nextSectionId)?.projectId !==
        nextProjectId
    )
      return context.json({ error: "Section does not belong to project" }, 400);
    /** Clients may reuse attachment metadata only from the task's existing comments. */
    if (previous !== undefined && result.data.comments !== undefined) {
      const allowed = new Map(previous.comments.map((comment) => [comment.id, comment.attachments ?? []]));
      const hasForgedAttachment = result.data.comments.some((comment) =>
        (comment.attachments ?? []).some(
          (attachment) =>
            !(comment.id === undefined ? [] : (allowed.get(comment.id) ?? [])).some(
              (existing) =>
                existing.id === attachment.id &&
                existing.name === attachment.name &&
                existing.mimeType === attachment.mimeType &&
                existing.size === attachment.size,
            ),
        ),
      );
      if (hasForgedAttachment)
        return context.json({ error: "Attachment metadata cannot be changed through task updates" }, 400);
    }
    const task = await taskRepository.patch(context.req.param("id"), result.data);

    /** After a successful update, delete attachment files no longer referenced by comments. */
    if (
      task !== null &&
      previous !== undefined &&
      attachmentStorageAvailable &&
      result.data.comments !== undefined
    ) {
      const retained = new Set(
        task.comments.flatMap((comment) => comment.attachments?.map((attachment) => attachment.id) ?? []),
      );
      const removed = previous.comments
        .flatMap((comment) => comment.attachments?.map((attachment) => attachment.id) ?? [])
        .filter((id) => !retained.has(id));
      await removeAttachments(removed);
    }

    return task === null ? context.json({ error: "Task not found" }, 404) : context.json({ task });
  });

  app.put("/tasks/:id/move", async (context) => {
    /** The section must belong to the project receiving the task. */
    const result = moveTaskSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid task move" }, 400);
    }

    const taskRepository = repositoryFor(context.get("userId"));
    if (
      result.data.sectionId !== null &&
      (await taskRepository.listSections()).find((section) => section.id === result.data.sectionId)
        ?.projectId !== result.data.projectId
    )
      return context.json({ error: "Section does not belong to project" }, 400);
    const task = await taskRepository.move(context.req.param("id"), result.data);

    return task === null ? context.json({ error: "Task not found" }, 404) : context.json({ task });
  });
};
