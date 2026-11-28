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
} from "./taskRoutes";
import {
  playwrightAttachmentFormSchema,
  playwrightCommentSchema,
  playwrightEntityParamsSchema,
  playwrightTableParamsSchema,
} from "./playwrightRoutes";
import { querySchema, recordsQuerySchema, tableSchema } from "./tools";
import type { AppHono } from "./appTypes";

extendZodWithOpenApi(z);

/** HTTP methods supported by the API route registry. */
type ApiMethod = "get" | "post" | "put" | "patch" | "delete";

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
  registry.registerPath({
    method,
    path,
    summary,
    tags: [tag],
    ...(authenticated ? { security: [{ sessionCookie: [] }] } : {}),
    ...(Object.keys(request).length === 0 ? {} : { request }),
    responses: Object.fromEntries(
      statuses.map((status) => [status, { description: responseDescription(status) }]),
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
  name: "mytodo_session",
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
const generateOpenApiDocument = () =>
  new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: {
      title: "MyTodo API",
      version: "1.0.0",
      description: "HTTP API for tasks, projects, users, and settings.",
    },
  });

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
