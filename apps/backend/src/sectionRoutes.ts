import type { AppHono, RepositoryForUser } from "./appTypes";
import { createSectionSchema } from "./appSchemas";
import { patchSectionSchema, reorderSectionSchema } from "./resourceSchemas";

/** Registers HTTP adapters for section operations owned by the authenticated user.
 * @param app Authenticated Hono application.
 * @param repositoryFor Creates a repository scoped to a user ID.
 * @param parseJson Parses a request body as JSON.
 * @returns No value.
 */
export const registerSectionRoutes = (
  app: AppHono,
  repositoryFor: RepositoryForUser,
  parseJson: (request: Request) => Promise<unknown>,
): void => {
  app.get("/sections", async (context) => {
    const sections = await repositoryFor(context.get("userId")).listSections();

    return context.json({ sections });
  });

  app.post("/sections", async (context) => {
    /** Before creating a section, verify that the project belongs to the user. */
    const result = createSectionSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid section payload" }, 400);
    }

    if (
      result.data.projectId !== null &&
      !(await repositoryFor(context.get("userId")).listProjects()).some(
        (project) => project.id === result.data.projectId,
      )
    )
      return context.json({ error: "Project not found" }, 404);

    const section = await repositoryFor(context.get("userId")).createSection(
      result.data.title,
      result.data.projectId,
    );

    return context.json({ section }, 201);
  });

  app.patch("/sections/:id/order", async (context) => {
    const result = reorderSectionSchema.safeParse(await parseJson(context.req.raw));
    if (!result.success) return context.json({ error: "Invalid section order" }, 400);
    const section = await repositoryFor(context.get("userId")).reorderSection(
      context.req.param("id"),
      result.data.beforeId,
      result.data.afterId,
    );
    return section === null ? context.json({ error: "Section not found" }, 404) : context.json({ section });
  });

  app.patch("/sections/:id", async (context) => {
    const result = patchSectionSchema.safeParse(await parseJson(context.req.raw));

    if (!result.success) {
      return context.json({ error: "Invalid section patch" }, 400);
    }

    const section = await repositoryFor(context.get("userId")).updateSection(
      context.req.param("id"),
      result.data.title,
    );

    return section === null ? context.json({ error: "Section not found" }, 404) : context.json({ section });
  });

  app.delete("/sections/:id", async (context) => {
    const deleted = await repositoryFor(context.get("userId")).deleteSection(context.req.param("id"));

    return deleted ? context.json({ deleted: true }) : context.json({ error: "Section not found" }, 404);
  });
};
