import { OpenAPIRegistry, OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import {
  createProjectSchema as createProjectBody,
  createSectionSchema as createSectionBody,
  createTaskSchema as createTaskBody,
  createUserSchema,
  inboxDescriptionSchema,
  loginSchema,
  updateAccountSchema,
  updateSettingsSchema,
  updateUserSchema,
} from "./appSchemas";
import {
  archiveProjectSchema,
  moveProjectSchema,
  moveTaskSchema,
  patchProjectSchema,
  patchSectionSchema,
  patchTaskSchema,
  reorderProjectSchema,
} from "./resourceSchemas";
import {
  playwrightAttachmentFormSchema,
  playwrightCommentSchema,
  playwrightEntityParamsSchema,
  playwrightTableParamsSchema,
} from "./playwrightRoutes";
import { querySchema, recordsQuerySchema, tableSchema } from "./tools";
import type { AppHono } from "./appTypes";
import type { Comment, Project, Section } from "@todoist-clone/domain";
import type { PublicUser } from "./users";

extendZodWithOpenApi(z);

/** HTTP methods supported by the API route registry. */
type ApiMethod = "get" | "post" | "put" | "patch" | "delete";

/** Public JSON representations returned by the application API.
 * @property {string} id - Stable entity identifier.
 * @property {string} title - Display title for task and project records.
 * @property {string} createdAt - Creation timestamp in ISO 8601 format.
 * @property {string} updatedAt - Last update timestamp in ISO 8601 format.
 */
const timestampSchema = z.string().datetime({ offset: true });
const attachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  size: z.number(),
});
const commentSchema: z.ZodType<Comment> = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: timestampSchema,
  attachments: z.array(attachmentSchema).optional(),
});
const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  dueDate: z.string().nullable(),
  labels: z.array(z.string()),
  comments: z.array(commentSchema),
  completed: z.boolean(),
  parentId: z.string().nullable(),
  projectId: z.string().nullable(),
  sectionId: z.string().nullable(),
  lexicalOrder: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
const taskNodeSchema = taskSchema.extend({ children: z.array(taskSchema) });
const projectSchema: z.ZodType<Project> = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  archived: z.boolean(),
  isExpanded: z.boolean(),
  parentId: z.string().nullable(),
  lexicalOrder: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
const sectionSchema: z.ZodType<Section> = z.object({
  id: z.string(),
  title: z.string(),
  projectId: z.string().nullable(),
  lexicalOrder: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
const publicUserSchema: z.ZodType<PublicUser> = z.object({
  id: z.string(),
  username: z.string(),
  isAdmin: z.boolean(),
});
const errorSchema = z.object({ error: z.string() });
const featureFlagsSchema = z.object({
  attachmentsEnabled: z.boolean(),
  projectArchivingEnabled: z.boolean(),
});
const successResponses: Record<string, z.ZodTypeAny> = {
  "GET /auth/status": z.object({
    accessMode: z.literal("password"),
    authenticated: z.boolean(),
    attachmentsEnabled: z.boolean(),
    projectArchivingEnabled: z.boolean(),
    user: publicUserSchema.nullable(),
  }),
  "POST /auth/login": z.object({ authenticated: z.literal(true) }),
  "POST /auth/logout": z.object({ authenticated: z.literal(false) }),
  "GET /features": featureFlagsSchema,
  "GET /settings": z.object({
    settings: z.object({
      confirmDelete: z.boolean(),
      accessMode: z.literal("password"),
      username: z.string(),
    }),
    currentUser: publicUserSchema,
  }),
  "PUT /settings": z.object({
    settings: z.object({
      confirmDelete: z.boolean(),
      accessMode: z.literal("password"),
      username: z.string(),
    }),
  }),
  "PATCH /auth/account": z.object({ user: publicUserSchema }),
  "GET /users": z.object({ users: z.array(publicUserSchema) }),
  "POST /users": z.object({ user: publicUserSchema }),
  "PATCH /users/{id}": z.object({ user: publicUserSchema }),
  "DELETE /users/{id}": z.object({ deleted: z.boolean() }),
  "GET /inbox/description": z.object({ description: z.string() }),
  "PUT /inbox/description": z.object({ description: z.string() }),
  "GET /tasks": z.object({ tasks: z.array(taskSchema), tree: z.array(taskNodeSchema) }),
  "POST /tasks": z.object({ task: taskSchema }),
  "PATCH /tasks/{id}": z.object({ task: taskSchema }),
  "DELETE /tasks/{id}": z.object({ deleted: z.boolean() }),
  "PUT /tasks/{id}/move": z.object({ task: taskSchema }),
  "POST /tasks/{id}/comments": z.object({ comment: commentSchema }),
  "GET /projects": z.object({ projects: z.array(projectSchema) }),
  "POST /projects": z.object({ project: projectSchema }),
  "PATCH /projects/{id}": z.object({ project: projectSchema }),
  "PATCH /projects/{id}/parent": z.object({ project: projectSchema }),
  "PATCH /projects/{id}/order": z.object({ project: projectSchema }),
  "POST /projects/{id}/duplicate": z.object({ project: projectSchema }),
  "PATCH /projects/{id}/archive": z.object({ project: projectSchema }),
  "DELETE /projects/{id}": z.object({ deleted: z.boolean() }),
  "GET /sections": z.object({ sections: z.array(sectionSchema) }),
  "POST /sections": z.object({ section: sectionSchema }),
  "PATCH /sections/{id}": z.object({ section: sectionSchema }),
  "PATCH /sections/{id}/order": z.object({ section: sectionSchema }),
  "DELETE /sections/{id}": z.object({ deleted: z.boolean() }),
  "GET /attachments/{id}": z.string(),
  "GET /tools-api/tables": z.object({ tables: z.array(z.string()) }),
  "GET /tools-api/records/{table}": z.object({ rows: z.array(z.record(z.unknown())), count: z.number() }),
  "POST /tools-api/clear-table": z.object({ cleared: z.number() }),
  "POST /tools-api/clear-all": z.object({ cleared: z.number() }),
  "POST /tools-api/drop-all": z.object({ dropped: z.literal(true) }),
  "POST /tools-api/migrate": z.object({ migrated: z.literal(true) }),
  "POST /tools-api/seed": z.object({ seeded: z.number() }),
  "POST /tools-api/query": z.object({ rows: z.array(z.record(z.unknown())), count: z.number() }),
  "POST /api/playwright/reset": z.object({ reset: z.literal(true) }),
  "DELETE /api/playwright/tables/{table}": z.object({ table: z.string(), deleted: z.number() }),
  "POST /api/playwright/entities/{entity}": z.union([
    z.object({ task: taskSchema }),
    z.object({ project: projectSchema }),
    z.object({ section: sectionSchema }),
    z.object({ comment: commentSchema }),
    z.object({ comment: commentSchema, attachment: attachmentSchema }),
  ]),
};

/** Registers an API operation using the same Zod schema used by its handler.
 * @param method HTTP method for the operation.
 * @param path OpenAPI path, using braces for path parameters.
 * @param summary Short operation description shown in Swagger UI.
 * @param tag Swagger tag grouping the operation.
 * @param body Zod request schema validated by the matching route handler.
 * @param statuses Successful or expected error response codes.
 * @param authenticated Whether the operation requires the session cookie.
 */
const registerOperation = (
  method: ApiMethod,
  path: string,
  summary: string,
  tag: string,
  body: z.ZodTypeAny | undefined,
  statuses: Array<number>,
  authenticated = true,
  contentType = "application/json",
  query: z.AnyZodObject | undefined = undefined,
  paramsSchema: z.AnyZodObject | undefined = undefined,
  additionalBodyContent: Record<string, z.ZodTypeAny> = {},
): void => {
  const params = Object.fromEntries(
    Array.from(path.matchAll(/\{([^}]+)\}/g), ([, name]) => [name, z.string()]),
  ) as Record<string, z.ZodString>;
  const request = {
    ...(Object.keys(params).length === 0 ? {} : { params: paramsSchema ?? z.object(params) }),
    ...(query === undefined ? {} : { query }),
    ...(body === undefined && Object.keys(additionalBodyContent).length === 0
      ? {}
      : {
          body: {
            content: {
              ...(body === undefined ? {} : { [contentType]: { schema: body } }),
              ...Object.fromEntries(
                Object.entries(additionalBodyContent).map(([mediaType, schema]) => [mediaType, { schema }]),
              ),
            },
          },
        }),
  };
  const operationKey = `${method.toUpperCase()} ${path}`;
  const successSchema = successResponses[operationKey];
  registry.registerPath({
    method,
    path,
    summary,
    tags: [tag],
    ...(authenticated ? { security: [{ sessionCookie: [] }] } : {}),
    ...(Object.keys(request).length === 0 ? {} : { request }),
    responses: Object.fromEntries(
      [...new Set([...statuses, ...(authenticated ? [401, 503] : [])])].map((status) => {
        const schema =
          status >= 200 && status < 300 ? successSchema : status >= 400 ? errorSchema : undefined;
        return [
          status,
          {
            description: responseDescription(status),
            ...((operationKey === "POST /auth/login" && status === 200) ||
            (operationKey === "POST /auth/logout" && status === 200)
              ? {
                  headers: {
                    "Set-Cookie": {
                      description:
                        "Sets or clears the todoist_session cookie. It is HttpOnly, SameSite=Lax, scoped to /, and Secure in production; login sets the session lifetime.",
                      schema: { type: "string" },
                    },
                  },
                }
              : {}),
            ...(schema === undefined
              ? {}
              : {
                  content: {
                    [operationKey === "GET /attachments/{id}"
                      ? "application/octet-stream"
                      : "application/json"]:
                      operationKey === "GET /attachments/{id}"
                        ? { schema: { type: "string", format: "binary" } }
                        : { schema },
                  },
                }),
          },
        ];
      }),
    ),
  });
};

/** Describes a response status in the generated API reference.
 * @param status HTTP response status code.
 * @returns A concise description for the response code.
 */
const responseDescription = (status: number): string => {
  if (status >= 200 && status < 300)
    return status === 201 ? "Resource created." : "Request completed successfully.";
  if (status === 400) return "Request payload is invalid.";
  if (status === 401) return "Authentication is required or credentials are invalid.";
  if (status === 403) return "The current user is not allowed to perform this operation.";
  if (status === 404) return "The requested resource was not found.";
  if (status === 409) return "The request conflicts with existing data.";
  if (status === 413) return "The uploaded content exceeds configured limits.";
  if (status === 503) return "The requested feature is unavailable.";
  return "Unexpected server error.";
};

/** Registry containing public API routes and their source Zod contracts. */
const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "sessionCookie", {
  type: "apiKey",
  in: "cookie",
  name: "todoist_session",
  description: "Created by POST /auth/login.",
});

registerOperation(
  "get",
  "/auth/status",
  "Read authentication status",
  "Authentication",
  undefined,
  [200],
  false,
);
registerOperation(
  "post",
  "/auth/login",
  "Create a session",
  "Authentication",
  loginSchema,
  [200, 401],
  false,
);
registerOperation(
  "post",
  "/auth/logout",
  "End the current session",
  "Authentication",
  undefined,
  [200],
  false,
);
registerOperation("get", "/features", "List enabled features", "System", undefined, [200], false);
registerOperation("get", "/settings", "Read user settings", "Settings", undefined, [200]);
registerOperation("put", "/settings", "Update user settings", "Settings", updateSettingsSchema, [200, 400]);
registerOperation(
  "patch",
  "/auth/account",
  "Update account credentials",
  "Authentication",
  updateAccountSchema,
  [200, 400, 409],
);
registerOperation("get", "/users", "List users (administrator)", "Users", undefined, [200, 403]);
registerOperation(
  "post",
  "/users",
  "Create a user (administrator)",
  "Users",
  createUserSchema,
  [201, 400, 403, 409],
);
registerOperation(
  "patch",
  "/users/{id}",
  "Update a user (administrator)",
  "Users",
  updateUserSchema,
  [200, 400, 403, 404, 409],
);
registerOperation(
  "delete",
  "/users/{id}",
  "Delete a user (administrator)",
  "Users",
  undefined,
  [200, 403, 404],
);
registerOperation("get", "/inbox/description", "Read Inbox description", "Settings", undefined, [200]);
registerOperation(
  "put",
  "/inbox/description",
  "Update Inbox description",
  "Settings",
  inboxDescriptionSchema,
  [200, 400],
);
/** Documents the multipart form accepted by the attachment upload handler. */
const commentUploadSchema = z.object({
  body: z.string().max(5000).optional(),
  files: z.array(z.any().openapi({ type: "string", format: "binary" })).optional(),
});
registerOperation(
  "post",
  "/tasks/{id}/comments",
  "Add a comment with optional files",
  "Attachments",
  commentUploadSchema,
  [201, 400, 404, 413, 503],
  true,
  "multipart/form-data",
);
registerOperation(
  "get",
  "/attachments/{id}",
  "Download a comment attachment",
  "Attachments",
  undefined,
  [200, 404, 503],
);
registerOperation("get", "/tasks", "List tasks and task tree", "Tasks", undefined, [200]);
registerOperation("post", "/tasks", "Create a task", "Tasks", createTaskBody, [201, 400]);
registerOperation("patch", "/tasks/{id}", "Update a task", "Tasks", patchTaskSchema, [200, 400, 404]);
registerOperation("delete", "/tasks/{id}", "Delete a task and descendants", "Tasks", undefined, [200, 404]);
registerOperation(
  "put",
  "/tasks/{id}/move",
  "Move or reorder a task",
  "Tasks",
  moveTaskSchema,
  [200, 400, 404],
);
registerOperation("get", "/projects", "List projects", "Projects", undefined, [200]);
registerOperation("post", "/projects", "Create a project", "Projects", createProjectBody, [201, 400, 404]);
registerOperation(
  "patch",
  "/projects/{id}",
  "Update a project",
  "Projects",
  patchProjectSchema,
  [200, 400, 404],
);
registerOperation("delete", "/projects/{id}", "Delete a project", "Projects", undefined, [200, 404]);
registerOperation(
  "patch",
  "/projects/{id}/parent",
  "Move a project",
  "Projects",
  moveProjectSchema,
  [200, 400, 404],
);
registerOperation(
  "patch",
  "/projects/{id}/order",
  "Reorder a project",
  "Projects",
  reorderProjectSchema,
  [200, 400, 404],
);
registerOperation(
  "post",
  "/projects/{id}/duplicate",
  "Duplicate a project",
  "Projects",
  undefined,
  [201, 404],
);
registerOperation(
  "patch",
  "/projects/{id}/archive",
  "Archive or restore a project",
  "Projects",
  archiveProjectSchema,
  [200, 400, 404],
);
registerOperation("get", "/sections", "List sections", "Sections", undefined, [200]);
registerOperation("post", "/sections", "Create a section", "Sections", createSectionBody, [201, 400, 404]);
registerOperation(
  "patch",
  "/sections/{id}",
  "Rename a section",
  "Sections",
  patchSectionSchema,
  [200, 400, 404],
);
registerOperation("delete", "/sections/{id}", "Delete a section", "Sections", undefined, [200, 404]);
registerOperation(
  "patch",
  "/sections/{id}/order",
  "Reorder a section",
  "Sections",
  reorderProjectSchema,
  [200, 400, 404],
);
registerOperation(
  "get",
  "/tools-api/tables",
  "List database tables (administrator, development only)",
  "Database tools",
  undefined,
  [200, 403, 404],
);
registerOperation(
  "get",
  "/tools-api/records/{table}",
  "Read database records (administrator, development only)",
  "Database tools",
  undefined,
  [200, 400, 403, 404],
  true,
  "application/json",
  recordsQuerySchema,
);
registerOperation(
  "post",
  "/tools-api/clear-table",
  "Clear one database table (administrator, development only)",
  "Database tools",
  tableSchema,
  [200, 400, 403, 404],
);
registerOperation(
  "post",
  "/tools-api/clear-all",
  "Clear application data (administrator, development only)",
  "Database tools",
  undefined,
  [200, 403, 404],
);
registerOperation(
  "post",
  "/tools-api/drop-all",
  "Drop application tables (administrator, development only)",
  "Database tools",
  undefined,
  [200, 403, 404],
);
registerOperation(
  "post",
  "/tools-api/migrate",
  "Run database migrations (administrator, development only)",
  "Database tools",
  undefined,
  [200, 403, 404],
);
registerOperation(
  "post",
  "/tools-api/seed",
  "Seed sample data (administrator, development only)",
  "Database tools",
  undefined,
  [200, 403, 404],
);
registerOperation(
  "post",
  "/tools-api/query",
  "Run a diagnostic SQL query (administrator, development only)",
  "Database tools",
  querySchema,
  [200, 400, 403, 404],
);
registerOperation(
  "post",
  "/api/playwright/reset",
  "Reset test data for the current user (Playwright helper)",
  "Playwright helpers",
  undefined,
  [200, 401, 503],
);
registerOperation(
  "delete",
  "/api/playwright/tables/{table}",
  "Clear an allowed table for the current user (Playwright helper)",
  "Playwright helpers",
  undefined,
  [200, 400, 401, 503],
  true,
  "application/json",
  undefined,
  playwrightTableParamsSchema,
);
registerOperation(
  "post",
  "/api/playwright/entities/{entity}",
  "Create a test entity for the current user (Playwright helper)",
  "Playwright helpers",
  z.union([createTaskBody, createProjectBody, createSectionBody, playwrightCommentSchema]),
  [201, 400, 401, 404, 503],
  true,
  "application/json",
  undefined,
  playwrightEntityParamsSchema,
  { "multipart/form-data": playwrightAttachmentFormSchema },
);

/** Creates the OpenAPI document from registered Zod contracts and route metadata.
 * @returns Generated OpenAPI 3.0 document.
 */
const generateOpenApiDocument = () => {
  const document = new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: {
      title: "MyTodo API",
      version: "1.0.0",
      description:
        "HTTP API for tasks, projects, users, and settings. Session authentication uses the HttpOnly todoist_session cookie. Attachments and project archiving are deployment-configured features; inspect GET /features before using them. Routes under /tools-api are development utilities, and /api/playwright routes are test-only helpers.",
    },
  }) as unknown as Record<string, unknown>;
  /** The generator cannot expand Zod lazy schemas, so define the recursive task node as an OpenAPI component. */
  const paths = document.paths as Record<string, unknown>;
  const taskPath = paths["/tasks"] as Record<string, unknown>;
  const getTasks = taskPath.get as Record<string, unknown>;
  const responses = getTasks.responses as Record<string, unknown>;
  const response = responses["200"] as Record<string, unknown>;
  const content = response.content as Record<string, unknown>;
  const json = content["application/json"] as Record<string, unknown>;
  const responseSchema = json.schema as Record<string, unknown>;
  const properties = responseSchema.properties as Record<string, unknown>;
  const tasks = properties.tasks as Record<string, unknown>;
  const task = tasks.items as Record<string, unknown>;
  const tree = properties.tree as Record<string, unknown>;
  const recursiveReference = { $ref: "#/components/schemas/TaskNode" };
  const taskProperties = task.properties as Record<string, unknown>;
  const components = document.components as Record<string, unknown>;
  const schemas = components.schemas as Record<string, unknown>;

  schemas.TaskNode = {
    ...task,
    properties: {
      ...taskProperties,
      children: { type: "array", items: recursiveReference },
    },
  };
  tree.items = recursiveReference;
  return document;
};

/** Registers OpenAPI JSON and the interactive Swagger UI.
 * @param app Hono application receiving documentation routes.
 * @returns No value.
 */
export const registerOpenApiRoutes = (app: AppHono): void => {
  app.get("/openapi.json", (context) => context.json(generateOpenApiDocument()));
  app.get("/docs", (context) =>
    context.html(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MyTodo API documentation</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>body { margin: 0; } .swagger-ui .topbar { display: none; }</style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>window.onload = () => SwaggerUIBundle({ url: "/openapi.json", dom_id: "#swagger-ui", withCredentials: true });</script>
  </body>
</html>`),
  );
};
