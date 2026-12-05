import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import type { ApplicationApi } from "./api";
import { createQueryClient } from "./App";
import { baseApi } from "./AppTestSupport";
import { SettingsPage } from "./pages/SettingsPage";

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

describe("SettingsPage", () => {
  it("saves the current user's deletion preference", async () => {
    const updateSettings = vi.fn(async (settings: Parameters<ApplicationApi["updateSettings"]>[0]) => ({
      confirmDelete: settings.confirmDelete,
      accessMode: "password" as const,
      username: "admin",
    }));
    const api = { ...baseApi([]), updateSettings };

    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <SettingsPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: /Ask for confirmation/ })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: /Ask for confirmation/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(updateSettings).toHaveBeenCalled());
    expect(updateSettings.mock.calls[0]?.[0]).toEqual({ confirmDelete: false });
  });

  it("lets a signed-in user update their own account without user administration", async () => {
    const updateOwnAccount = vi.fn(async (account: Parameters<ApplicationApi["updateOwnAccount"]>[0]) => ({
      id: "admin",
      username: account.username,
      isAdmin: true,
    }));
    const api = { ...baseApi([]), updateOwnAccount };
    render(
      <QueryClientProvider client={createQueryClient()}>
        <BrowserRouter>
          <SettingsPage api={api} />
        </BrowserRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Your account" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Users" })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: "Username" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Username" }), "NewAdmin");
    await userEvent.type(screen.getByLabelText("New password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Save account" }));

    await waitFor(() =>
      expect(updateOwnAccount.mock.calls[0]?.[0]).toEqual({ username: "newadmin", password: "x" }),
    );
  });
});
