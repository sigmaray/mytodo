import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryClient } from "./App";
import { baseApi } from "./AppTestSupport";
import { LoginPage } from "./pages/LoginPage";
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

describe("LoginPage", () => {
  it("shows the password only while the unchecked visibility option is enabled", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <LoginPage api={baseApi([])} />
      </QueryClientProvider>,
    );

    const password = screen.getByLabelText("Password");
    const visibilityToggle = screen.getByRole("checkbox", { name: "Show password" });
    expect(visibilityToggle).not.toBeChecked();
    expect(password).toHaveAttribute("type", "password");
    await userEvent.click(visibilityToggle);
    expect(password).toHaveAttribute("type", "text");
    await userEvent.click(visibilityToggle);
    expect(password).toHaveAttribute("type", "password");
  });
});
