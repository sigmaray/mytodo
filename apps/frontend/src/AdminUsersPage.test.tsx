import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import type { ApplicationApi } from "./api";
import { createQueryClient } from "./App";
import { baseApi } from "./AppTestSupport";
import { AdminUsersPage } from "./pages/AdminUsersPage";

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

describe("AdminUsersPage", () => {
  it("creates users in a dialog and reports password confirmation errors there", async () => {
    const createUser = vi.fn(async (user: Parameters<ApplicationApi["createUser"]>[0]) => ({
      id: "created",
      username: user.username,
      isAdmin: user.isAdmin,
    }));
    const api = { ...baseApi([]), createUser };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <AdminUsersPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole("table");
    expect(screen.getByRole("columnheader", { name: "ID" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create user" }));
    const dialog = screen.getByRole("dialog", { name: "Create user" });
    await userEvent.type(within(dialog).getByLabelText("Username"), "Sam");
    await userEvent.type(within(dialog).getByLabelText("Password"), "x");
    await userEvent.type(within(dialog).getByLabelText("Confirm password"), "y");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create user" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Password confirmation does not match.");
    expect(createUser).not.toHaveBeenCalled();

    await userEvent.clear(within(dialog).getByLabelText("Confirm password"));
    await userEvent.type(within(dialog).getByLabelText("Confirm password"), "x");
    await userEvent.click(within(dialog).getByLabelText("Administrator"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Create user" }));

    await waitFor(() =>
      expect(createUser.mock.calls[0]?.[0]).toEqual({ username: "sam", password: "x", isAdmin: true }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("edits users in a dialog and leaves an unchanged password out of the update", async () => {
    const updateUser = vi.fn(async (id: string, patch: Parameters<ApplicationApi["updateUser"]>[1]) => ({
      id,
      username: patch.username ?? "admin",
      isAdmin: patch.isAdmin ?? true,
    }));
    const api = {
      ...baseApi([]),
      listUsers: async () => [{ id: "user-123", username: "sam", isAdmin: false }],
      updateUser,
    };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <AdminUsersPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole("cell", { name: "user-123" });
    await userEvent.click(screen.getByRole("button", { name: "Edit user sam" }));
    const dialog = screen.getByRole("dialog", { name: "Edit user sam" });
    await userEvent.clear(within(dialog).getByLabelText("Username"));
    await userEvent.type(within(dialog).getByLabelText("Username"), "NewSam");
    await userEvent.click(within(dialog).getByLabelText("Administrator"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith("user-123", { username: "newsam", isAdmin: true }),
    );
  });

  it("closes both account dialogs with Escape", async () => {
    const api = {
      ...baseApi([]),
      listUsers: async () => [{ id: "user-123", username: "sam", isAdmin: false }],
    };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <AdminUsersPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole("cell", { name: "user-123" });
    await userEvent.click(screen.getByRole("button", { name: "Create user" }));
    expect(screen.getByRole("dialog", { name: "Create user" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Edit user sam" }));
    expect(screen.getByRole("dialog", { name: "Edit user sam" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
