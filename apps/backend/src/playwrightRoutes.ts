import postgres from "postgres";
import { z } from "zod";
import { createProjectSchema, createSectionSchema, createTaskSchema, parseJson } from "./appSchemas";
import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import type { AppHono, RepositoryForUser } from "./appTypes";
import type { AttachmentStorage } from "./attachmentStorage";

extendZodWithOpenApi(z);

/** Validates the test database tables that can be cleared through the helper API. */
export const playwrightTableParamsSchema = z.object({
  table: z.enum(["tasks", "task_comments", "sections", "projects"]),
});

/** Validates the supported entity names accepted by the helper API. */
export const playwrightEntityParamsSchema = z.object({
  entity: z.enum(["task", "project", "section", "comment", "attachment"]),
});

/** Validates JSON comment fixtures created by Playwright scenarios.
 * @property {string} taskId - ID of the task receiving the comment.
 * @property {string} body - Non-empty comment text.
 */
export const playwrightCommentSchema = z
  .object({ taskId: z.string().min(1), body: z.string().max(5000).default("") })
  .refine((value) => value.body.trim().length > 0);

/** Describes the multipart attachment fixture payload accepted by the helper API.
 * @property {string} taskId - ID of the task receiving the attachment.
 * @property {string} [body] - Optional comment text associated with the file.
 * @property {Array<File>} files - Exactly one file up to 10 MB.
 */
export const playwrightAttachmentFormSchema = z.object({
  taskId: z.string(),
  body: z.string().max(5000).default(""),
  files: z.array(z.any().openapi({ type: "string", format: "binary" })).length(1),
});

/**
 * Registers private helper routes used to prepare Playwright scenarios.
 *
 * @param {AppHono} app
 * @param {{ database: ReturnType<typeof postgres>; attachmentStorage: AttachmentStorage; attachmentStorageAvailable: boolean; repositoryFor: RepositoryForUser; }} dependencies
 * @param {ReturnType<typeof postgres>} dependencies.database - Connection to a database reserved for Playwright tests.
 * @param {AttachmentStorage} dependencies.attachmentStorage - File storage used by tests for temporary attachments.
 * @param {boolean} dependencies.attachmentStorageAvailable - Whether test attachments can be created and read.
 * @param {RepositoryForUser} dependencies.repositoryFor - Returns the domain repository for the test request user.
 */
export const registerPlaywrightRoutes = (
  app: AppHono,
  dependencies: {
    database: ReturnType<typeof postgres>;

    attachmentStorage: AttachmentStorage;

    attachmentStorageAvailable: boolean;

    repositoryFor: RepositoryForUser;
  },
) => {
  /** Keep the table and entity list limited so this test API cannot become an arbitrary SQL interface. */
  const {
    database: playwrightDatabase,
    attachmentStorage,
    attachmentStorageAvailable,
    repositoryFor,
  } = dependencies;
  /** The allowlist prevents clearing account data or running arbitrary SQL. */
  const testTables = {
    /** Tasks table. */
    tasks: "tasks",
    /** Comments table. */
    task_comments: "task_comments",
    /** Sections table. */
    sections: "sections",
    /** Projects table. */
    projects: "projects",
  } as const;
  /**
   * Deletes a user's data from an allowed table and removes its attachment files.
   *
   * @param {keyof typeof testTables} table
   * @param {string} userId
   * @returns The cleanup result.
   */
  const clearTestTable = async (table: keyof typeof testTables, userId: string) => {
    /** Before deleting tasks or comments, collect attachment IDs for filesystem cleanup. */
    const attachmentRows =
      table === "tasks" || table === "task_comments"
        ? await playwrightDatabase<
            { attachments: unknown }[]
          >`SELECT attachments FROM task_comments WHERE user_id = ${userId}`
        : [];
    /** Use only allowlisted table names and pass the user ID as a SQL parameter. */
    const result = await playwrightDatabase.unsafe(`DELETE FROM ${testTables[table]} WHERE user_id = $1`, [
      userId,
    ]);
    if (attachmentStorage.enabled) {
      const attachmentIds = attachmentRows.flatMap((row) =>
        Array.isArray(row.attachments)
          ? row.attachments.flatMap((attachment) =>
              typeof attachment === "object" &&
              attachment !== null &&
              "id" in attachment &&
              typeof attachment.id === "string" &&
              /^[0-9a-f-]{36}$/i.test(attachment.id)
                ? [attachment.id]
                : [],
            )
          : [],
      );
      await attachmentStorage.removeMany(attachmentIds);
    }
    return result.count;
  };

  app.post("/api/playwright/reset", async (context) => {
    /** Clear only test entity data, preserving users and sessions. */
    const userId = context.get("userId");
    if (attachmentStorage.enabled) await clearTestTable("task_comments", userId);
    await playwrightDatabase.begin(async (transaction) => {
      await transaction`DELETE FROM tasks`;
      await transaction`DELETE FROM sections`;
      await transaction`DELETE FROM projects`;
      await transaction`DELETE FROM sessions WHERE user_id <> ${userId}`;
      await transaction`DELETE FROM users WHERE id <> ${userId}`;
      await transaction`UPDATE users SET confirm_delete = true, inbox_description = '' WHERE id = ${userId}`;
    });
    return context.json({ reset: true });
  });

  app.delete("/api/playwright/tables/:table", async (context) => {
    /** Delete records only from a table that passed the allowlist check. */
    const result = playwrightTableParamsSchema.safeParse({ table: context.req.param("table") });
    if (!result.success) return context.json({ error: "Unsupported test table" }, 400);
    const table = result.data.table;
    const deleted = await clearTestTable(table as keyof typeof testTables, context.get("userId"));
    return context.json({ table, deleted });
  });

  app.post("/api/playwright/entities/:entity", async (context) => {
    /** Create a supported test entity from the validated request body. */
    const entityResult = playwrightEntityParamsSchema.safeParse({ entity: context.req.param("entity") });
    if (!entityResult.success) return context.json({ error: "Unsupported test entity" }, 400);
    const entity = entityResult.data.entity;
    const taskRepository = repositoryFor(context.get("userId"));
    if (entity === "task") {
      const result = createTaskSchema.safeParse(await parseJson(context.req.raw));
      if (!result.success) return context.json({ error: "Invalid task payload" }, 400);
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
      const task = await taskRepository.create(
        result.data.title,
        result.data.parentId,
        result.data.projectId,
        result.data.sectionId,
      );
      return context.json({ task }, 201);
    }
    if (entity === "project") {
      const result = createProjectSchema.safeParse(await parseJson(context.req.raw));
      if (!result.success) return context.json({ error: "Invalid project payload" }, 400);
      if (
        result.data.parentId !== null &&
        !(await taskRepository.listProjects()).some((project) => project.id === result.data.parentId)
      )
        return context.json({ error: "Parent project not found" }, 404);
      const project =
        result.data.parentId === null
          ? await taskRepository.createProject(result.data.title)
          : await taskRepository.createSubproject(result.data.title, result.data.parentId);
      return context.json({ project }, 201);
    }
    if (entity === "section") {
      const result = createSectionSchema.safeParse(await parseJson(context.req.raw));
      if (!result.success) return context.json({ error: "Invalid section payload" }, 400);
      if (
        result.data.projectId !== null &&
        !(await taskRepository.listProjects()).some((project) => project.id === result.data.projectId)
      )
        return context.json({ error: "Project not found" }, 404);
      const section = await taskRepository.createSection(result.data.title, result.data.projectId);
      return context.json({ section }, 201);
    }
    if (entity === "comment") {
      const result = playwrightCommentSchema.safeParse(await parseJson(context.req.raw));
      if (!result.success) return context.json({ error: "Invalid comment payload" }, 400);
      const task = (await taskRepository.list()).find((item) => item.id === result.data.taskId);
      if (task === undefined) return context.json({ error: "Task not found" }, 404);
      const comment = {
        id: crypto.randomUUID(),
        body: result.data.body,
        createdAt: new Date().toISOString(),
      };
      if (!(await taskRepository.addComment(task.id, comment)))
        return context.json({ error: "Task not found" }, 404);
      return context.json({ comment }, 201);
    }
    if (entity === "attachment") {
      if (!attachmentStorageAvailable) return context.json({ error: "Attachments are disabled" }, 503);
      let form: FormData;
      try {
        form = await context.req.formData();
      } catch {
        return context.json({ error: "Invalid multipart form" }, 400);
      }
      const taskId = String(form.get("taskId") ?? "");
      const body = String(form.get("body") ?? "").trim();
      const task = (await taskRepository.list()).find((item) => item.id === taskId);
      if (task === undefined) return context.json({ error: "Task not found" }, 404);
      const formResult = playwrightAttachmentFormSchema.safeParse({
        taskId,
        body,
        files: form.getAll("files").filter((entry): entry is File => entry instanceof File && entry.size > 0),
      });
      if (!formResult.success || body.length > 5000 || formResult.data.files[0]!.size > 10 * 1024 * 1024)
        return context.json({ error: "One attachment up to 10 MB is required" }, 400);
      const file = formResult.data.files[0]!;
      const [attachment] = await attachmentStorage.saveMany([file]);
      const comment = {
        id: crypto.randomUUID(),
        body,
        createdAt: new Date().toISOString(),
        attachments: [attachment],
      };
      try {
        if (!(await taskRepository.addComment(task.id, comment))) throw new Error("Task not found");
        return context.json({ comment, attachment }, 201);
      } catch {
        await attachmentStorage.remove(attachment.id);
        return context.json({ error: "Could not create test attachment" }, 500);
      }
    }
    return context.json({ error: "Unsupported test entity" }, 400);
  });
};
