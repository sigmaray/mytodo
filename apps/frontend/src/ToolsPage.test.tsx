import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import { createQueryClient } from "./App";
import type { ToolsApi } from "./toolsApi";
import { ToolsPage } from "./pages/ToolsPage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("ToolsPage", () => {
  it("runs database tool actions", async () => {
    const clearTable = vi.fn(async () => ({ cleared: true }));
    const runQuery = vi.fn(async () => ({ rows: [{ id: "1" }] }));
    const api: ToolsApi = {
      listTables: async () => ["tasks"],
      listRecords: async (table, limit) => ({ table, limit, rows: [{ id: 1 }] }),
      clearTable,
      dropAllTables: async () => ({ dropped: true }),
      migrate: async () => ({ migrated: true }),
      clearAllTables: async () => ({ cleared: true }),
      seed: async () => ({ seeded: true }),
      runQuery,
    };

    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <ToolsPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Database Tools")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View records" }));
    await waitFor(() => expect(screen.getByText(/"limit": "10"/)).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Clear selected table" }));

    await waitFor(() => expect(clearTable).toHaveBeenCalledWith("tasks"));

    await userEvent.clear(screen.getByLabelText("PostgreSQL query"));
    await userEvent.type(screen.getByLabelText("PostgreSQL query"), "SELECT 1;");
    await userEvent.click(screen.getByRole("button", { name: "Run query" }));

    await waitFor(() => expect(runQuery).toHaveBeenCalledWith("SELECT 1;"));
  });
});
