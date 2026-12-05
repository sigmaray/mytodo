import { afterEach, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { createApp } from "./app";
import { cleanupTestResources, createTestAgent } from "./appTestUtils";

afterEach(cleanupTestResources);

describe("API documentation", () => {
  it.each(["development", "test"])("serves documentation in %s mode", async (mode) => {
    const app = createApp(undefined, { mode });
    const specification = await app.request("/openapi.json");
    const documentation = await app.request("/docs");

    expect(specification.status).toBe(200);
    expect(documentation.status).toBe(200);
  });

  it("does not serve documentation in production mode", async () => {
    const app = createApp(undefined, { mode: "production" });

    expect((await app.request("/openapi.json")).status).toBe(404);
    expect((await app.request("/docs")).status).toBe(404);
  });

  it("serves an OpenAPI document and Swagger UI without authentication", async () => {
    const agent = await createTestAgent();
    const specification = await agent.get("/openapi.json").expect(200);
    const documentation = await agent.get("/docs").expect(200);

    expect(specification.body.openapi).toBe("3.0.3");
    expect(
      specification.body.paths["/tasks/{id}/move"].put.requestBody.content["application/json"].schema
        .properties,
    ).toHaveProperty("beforeId");
    expect(
      specification.body.paths["/tasks"].post.requestBody.content["application/json"].schema.properties,
    ).toHaveProperty("title");
    expect(specification.body.paths["/tasks/{id}/comments"].post.requestBody.content).toHaveProperty(
      "multipart/form-data",
    );
    expect(specification.body.components.securitySchemes.sessionCookie.in).toBe("cookie");
    expect(specification.body.components.securitySchemes.sessionCookie.name).toBe("todoist_session");
    expect(
      specification.body.paths["/tasks"].get.responses["200"].content["application/json"].schema.properties
        .tasks.items,
    ).toBeDefined();
    expect(
      specification.body.paths["/tasks"].get.responses["200"].content["application/json"].schema.properties
        .tree.items.$ref,
    ).toBe("#/components/schemas/TaskNode");
    expect(specification.body.components.schemas.TaskNode.properties.children.items.$ref).toBe(
      "#/components/schemas/TaskNode",
    );
    expect(
      specification.body.paths["/tasks/{id}"].patch.responses["200"].content["application/json"].schema
        .properties.task.properties.dueDate,
    ).toBeDefined();
    expect(
      specification.body.paths["/tasks/{id}"].patch.responses["400"].content["application/json"].schema
        .properties.error.type,
    ).toBe("string");
    expect(
      specification.body.paths["/auth/login"].post.responses["200"].content["application/json"].schema
        .properties.authenticated.enum,
    ).toEqual([true]);
    expect(specification.body.paths["/auth/login"].post.responses["200"].headers["Set-Cookie"]).toBeDefined();
    expect(
      specification.body.paths["/tasks"].get.responses["401"].content["application/json"].schema,
    ).toMatchObject({
      properties: { error: { type: "string" } },
    });
    expect(specification.body.paths["/tasks"].get.responses["503"]).toBeDefined();
    expect(documentation.text).toContain("SwaggerUIBundle");
    expect(documentation.text).toContain("/openapi.json");
  });

  it("keeps the checked-in OpenAPI artifact synchronized with the live document", async () => {
    const app = createApp(undefined, { mode: "development" });
    const response = await app.request("/openapi.json");
    const artifact = JSON.parse(await readFile(new URL("../openapi.json", import.meta.url), "utf8"));

    expect(await response.json()).toEqual(artifact);
  });

  it("documents every registered API route except documentation pages", async () => {
    const app = createApp(undefined, {
      databaseUrl: "postgres://todoist:todoist@127.0.0.1:1/openapi-route-check",
      playwrightApiEnabled: true,
    });
    const response = await app.request("/openapi.json");
    const { paths } = (await response.json()) as {
      paths: Record<
        string,
        Record<
          string,
          {
            requestBody?: { content: Record<string, unknown> };
            parameters?: Array<{ schema: { enum: Array<string> } }>;
          }
        >
      >;
    };
    const documentedOperations = Object.entries(paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${path}`),
    );
    const intentionallyUndocumentedRoutes = ["GET /docs", "GET /openapi.json"];
    const registeredOperations = app.routes
      .filter(({ method, path }) => {
        if (method === "ALL") return false;
        const openApiPath = path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
        return !intentionallyUndocumentedRoutes.includes(`${method} ${openApiPath}`);
      })
      .map(({ method, path }) => `${method} ${path.replace(/:([A-Za-z0-9_]+)/g, "{$1}")}`);

    expect(response.status).toBe(200);
    expect([...new Set(documentedOperations)].sort()).toEqual([...new Set(registeredOperations)].sort());
    expect(paths["/api/playwright/entities/{entity}"].post.requestBody?.content).toHaveProperty(
      "multipart/form-data",
    );
    expect(paths["/api/playwright/tables/{table}"].delete.parameters?.[0]?.schema.enum).toEqual([
      "tasks",
      "task_comments",
      "sections",
      "projects",
    ]);
  });
});
