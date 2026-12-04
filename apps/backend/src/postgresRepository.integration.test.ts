import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createPostgresTaskRepository } from "./db/repository";
import { createPostgresUserRepository } from "./db/users-repository";

const databaseUrl = process.env.POSTGRES_TEST_DATABASE_URL;
describe.skipIf(databaseUrl === undefined)("PostgreSQL repository integration", () => {
  const client = postgres(databaseUrl ?? "postgres://unused", { max: 1 });
  const users = createPostgresUserRepository(databaseUrl ?? "postgres://unused");
  let userId = "";
  let repository: ReturnType<typeof createPostgresTaskRepository>;

  beforeAll(async () => {
    await migrate((await import("drizzle-orm/postgres-js")).drizzle(client), {
      migrationsFolder: new URL("../drizzle", import.meta.url).pathname,
    });
    const user = await users.create(`integration-${crypto.randomUUID()}`, "unused-hash", false);
    userId = user.id;
    repository = createPostgresTaskRepository(databaseUrl ?? "postgres://unused", userId, client);
  });

  afterAll(async () => {
    if (userId !== "") await users.delete(userId);
    await users.close();
    await client.end();
  });

  it("persists user-scoped projects, task hierarchy, and lexical order", async () => {
    const project = await repository.createProject("Integration project");
    const parent = await repository.create("Parent task", null, project.id, null);
    const child = await repository.create("Nested task", parent.id, project.id, null);
    const sibling = await repository.create("Sibling task", null, project.id, null);
    await repository.move(sibling.id, {
      parentId: null,
      projectId: project.id,
      sectionId: null,
      beforeId: parent.id,
      afterId: null,
    });

    const persistedTasks = await repository.list();
    const persistedParent = persistedTasks.find((task) => task.id === parent.id);
    const persistedSibling = persistedTasks.find((task) => task.id === sibling.id);
    expect(persistedParent).toMatchObject({ id: parent.id, projectId: project.id });
    expect(persistedTasks.some((task) => task.id === child.id && task.parentId === parent.id)).toBe(true);
    expect(persistedSibling?.lexicalOrder).toBeDefined();
    expect(persistedParent?.lexicalOrder).toBeDefined();
    expect(
      persistedSibling !== undefined &&
        persistedParent !== undefined &&
        persistedSibling.lexicalOrder < persistedParent.lexicalOrder,
    ).toBe(true);

    const isolatedUserId = crypto.randomUUID();
    const isolatedRepository = createPostgresTaskRepository(
      databaseUrl ?? "postgres://unused",
      isolatedUserId,
      client,
    );
    expect(await isolatedRepository.list()).toEqual([]);
  });
});
