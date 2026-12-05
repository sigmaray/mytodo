import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Section, Task } from "@todoist-clone/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi, renderApp, section, task } from "./AppTestSupport";

/** Restores browser and mock state after each rendered section scenario. */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Sets the inbox route and default confirmation behavior for section actions. */
beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("TaskApp", () => {
  it("updates and deletes inbox sections", async () => {
    const updateSection = vi.fn(
      async (id: string, title: string): Promise<Section> => section({ id, title }),
    );
    const deleteSection = vi.fn(async () => undefined);

    renderApp({
      ...baseApi([]),
      listSections: async () => [section({ id: "section-1", title: "Later" })],
      updateSection,
      deleteSection,
    });

    await screen.findByRole("heading", { name: "Later" });
    await userEvent.click(screen.getByRole("button", { name: "Edit section Later" }));
    const editInput = screen.getAllByLabelText("Section title").at(-1) as HTMLInputElement | undefined;

    if (editInput === undefined) {
      throw new Error("Missing section edit input");
    }

    expect(editInput.selectionStart).toBe("Later".length);
    expect(editInput.selectionEnd).toBe("Later".length);
    await userEvent.clear(editInput);
    await userEvent.type(editInput, "Soon");
    await userEvent.click(screen.getByRole("button", { name: "Save section" }));

    await waitFor(() => expect(updateSection).toHaveBeenCalledWith("section-1", "Soon"));

    await userEvent.click(await screen.findByRole("button", { name: "Delete section Soon" }));

    await waitFor(() => expect(deleteSection).toHaveBeenCalledWith("section-1"));
  });

  it("adds section tasks at the top or bottom from the matching button", async () => {
    const createTask = vi.fn(
      async (
        title: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> => task({ id: title, title, projectId, sectionId, parentId }),
    );
    const moveTask = vi.fn(
      async (
        id: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> => task({ id, title: "Created task", projectId, sectionId, parentId }),
    );
    renderApp({
      ...baseApi([task({ id: "existing-task", title: "Existing task", sectionId: "section-1" })]),
      listSections: async () => [section({ id: "section-1", title: "Later" })],
      createTask,
      moveTask,
    });

    await screen.findByText("Existing task");
    expect(screen.getByRole("button", { name: "Add task to bottom of section Later" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add task to section Later" }));
    await userEvent.type(screen.getByLabelText("New task title"), "First task");
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Add task" })).getByRole("button", { name: "Add task" }),
    );
    await waitFor(() =>
      expect(moveTask).toHaveBeenCalledWith("First task", null, "section-1", null, "existing-task", null),
    );

    await userEvent.click(screen.getByRole("button", { name: "Add task to bottom of section Later" }));
    await userEvent.type(screen.getByLabelText("New task title"), "Last task");
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Add task" })).getByRole("button", { name: "Add task" }),
    );
    await waitFor(() => expect(createTask).toHaveBeenCalledWith("Last task", null, "section-1", null));
    expect(moveTask).toHaveBeenCalledTimes(1);
  });
});
