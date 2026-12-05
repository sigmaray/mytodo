import { readJson, postJson } from "./apiHttp";

/**
 * Requests used by the database tools administration page.
 *
 * @typedef {Object} ToolsApi
 * @property listTables - Returns the tables available for administration.
 * @property listRecords - Loads records from the selected table, up to the requested limit.
 * @property clearTable - Deletes records from the selected table.
 * @property dropAllTables - Drops the database tables.
 * @property migrate - Applies database migrations.
 * @property clearAllTables - Clears all tables.
 * @property seed - Seeds the database with sample data.
 * @property runQuery - Runs an administrator-provided SQL query.
 */
export type ToolsApi = {
  listTables: () => Promise<Array<string>>;

  listRecords: (table: string, limit: "10" | "100" | "all") => Promise<unknown>;

  clearTable: (table: string) => Promise<unknown>;

  dropAllTables: () => Promise<unknown>;

  migrate: () => Promise<unknown>;

  clearAllTables: () => Promise<unknown>;

  seed: () => Promise<unknown>;

  runQuery: (sql: string) => Promise<unknown>;
};

/**
 * Creates an HTTP client for database administration tools.
 *
 * @param [baseUrl]
 * @returns {ToolsApi}
 */
export const createToolsApi = (baseUrl = ""): ToolsApi => ({
  listTables: async () => {
    const data = await readJson<{ tables: Array<string> }>(await fetch(`${baseUrl}/tools-api/tables`));

    return data.tables;
  },
  listRecords: async (table, limit) =>
    readJson(await fetch(`${baseUrl}/tools-api/records/${encodeURIComponent(table)}?limit=${limit}`)),
  clearTable: async (table) => postJson(`${baseUrl}/tools-api/clear-table`, { table }),
  dropAllTables: async () => postJson(`${baseUrl}/tools-api/drop-all`),
  migrate: async () => postJson(`${baseUrl}/tools-api/migrate`),
  clearAllTables: async () => postJson(`${baseUrl}/tools-api/clear-all`),
  seed: async () => postJson(`${baseUrl}/tools-api/seed`),
  runQuery: async (sql) => postJson(`${baseUrl}/tools-api/query`, { sql }),
});
