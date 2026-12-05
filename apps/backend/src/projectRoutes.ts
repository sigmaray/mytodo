import type { AppHono, RepositoryForUser } from "./appTypes";
import { createProjectSchema } from "./appSchemas";
import {
  archiveProjectSchema,
  moveProjectSchema,
  patchProjectSchema,
  reorderProjectSchema,
} from "./resourceSchemas";

/** Registers HTTP adapters for project operations owned by the authenticated user.
 * @param app Authenticated Hono application.
 * @param repositoryFor Creates a repository scoped to a user ID.
 * @param parseJson Parses a request body as JSON.
 * @param projectArchivingEnabled Controls whether archive routes are available.
 * @returns No value.
 */
export const registerProjectRoutes = (
  app: AppHono,
  repositoryFor: RepositoryForUser,
  parseJson: (request: Request) => Promise<unknown>,
  projectArchivingEnabled: boolean,
): void => {
  app.get("/projects", async (context) => {
    const projects = await repositoryFor(context.get("userId")).listProjects();

    return context.json({ projects });
  });

  app.post("/projects", async (context) => {
    const result = createProjectSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid project payload" }, 400);
    }

    if (
      result.data.parentId !== null &&
      !(await repositoryFor(context.get("userId")).listProjects()).some(
        (project) => project.id === result.data.parentId,
      )
    )
      return context.json({ error: "Parent project not found" }, 404);
    const project =
      result.data.parentId === null
        ? await repositoryFor(context.get("userId")).createProject(result.data.title)
        : await repositoryFor(context.get("userId")).createSubproject(
            result.data.title,
            result.data.parentId,
          );

    return context.json({ project }, 201);
  });

  app.patch("/projects/:id/parent", async (context) => {
    const result = moveProjectSchema.safeParse(await parseJson(context.req.raw));
    if (!result.success) return context.json({ error: "Invalid project parent" }, 400);
    if (
      result.data.parentId !== null &&
      !(await repositoryFor(context.get("userId")).listProjects()).some(
        (project) => project.id === result.data.parentId,
      )
    )
      return context.json({ error: "Parent project not found" }, 404);
    const project = await repositoryFor(context.get("userId")).moveProject(
      context.req.param("id"),
      result.data.parentId,
    );
    return project === null
      ? context.json({ error: "Project not found or invalid parent" }, 404)
      : context.json({ project });
  });

  app.patch("/projects/:id", async (context) => {
    const result = patchProjectSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid project patch" }, 400);
    }

    const project = await repositoryFor(context.get("userId")).updateProject(
      context.req.param("id"),
      result.data,
    );

    return project === null ? context.json({ error: "Project not found" }, 404) : context.json({ project });
  });

  app.patch("/projects/:id/order", async (context) => {
    const result = reorderProjectSchema.safeParse(await parseJson(context.req.raw));
    if (!result.success) return context.json({ error: "Invalid project order" }, 400);
    const project = await repositoryFor(context.get("userId")).reorderProject(
      context.req.param("id"),
      result.data.beforeId,
      result.data.afterId,
    );
    return project === null ? context.json({ error: "Project not found" }, 404) : context.json({ project });
  });

  app.post("/projects/:id/duplicate", async (context) => {
    const project = await repositoryFor(context.get("userId")).duplicateProject(context.req.param("id"));
    return project === null
      ? context.json({ error: "Project not found" }, 404)
      : context.json({ project }, 201);
  });

  app.patch("/projects/:id/archive", async (context) => {
    if (!projectArchivingEnabled) return context.json({ error: "Project archiving is disabled" }, 503);
    const result = archiveProjectSchema.safeParse(await parseJson(context.req.raw));
    if (!result.success) return context.json({ error: "Invalid archive state" }, 400);
    const project = await repositoryFor(context.get("userId")).setProjectArchived(
      context.req.param("id"),
      result.data.archived,
    );
    return project === null ? context.json({ error: "Project not found" }, 404) : context.json({ project });
  });

  app.delete("/projects/:id", async (context) => {
    const deleted = await repositoryFor(context.get("userId")).deleteProject(context.req.param("id"));

    return deleted ? context.json({ deleted: true }) : context.json({ error: "Project not found" }, 404);
  });
};
