import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Task } from "@todoist-clone/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi, renderApp, savedComments, task } from "./AppTestSupport";
import type { ApplicationApi } from "./api";

/** Restores browser and mock state after each mobile details scenario. */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Sets a stable route and confirms destructive mobile section actions. */
beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("TaskApp", () => {
  it("reveals optional Add task fields from mobile shortcuts and focuses their inputs", async () => {
    renderApp(baseApi([]));
    await userEvent.click(await screen.findByRole("button", { name: "Add task Q" }));
    const dialog = screen.getByRole("dialog", { name: "Add task" });
    const shortcuts = within(dialog.querySelector(".add-task-mobile-shortcuts") as HTMLElement);

    await userEvent.click(shortcuts.getByRole("button", { name: "Description" }));
    expect(within(dialog).getByLabelText("New task description")).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Clear description and hide section" }));
    expect(shortcuts.getByRole("button", { name: "Description" })).toBeInTheDocument();

    await userEvent.click(shortcuts.getByRole("button", { name: "Labels" }));
    expect(within(dialog).getByLabelText("New task labels")).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove labels and hide section" }));
    expect(shortcuts.getByRole("button", { name: "Labels" })).toBeInTheDocument();

    await userEvent.click(shortcuts.getByRole("button", { name: "Date" }));
    const dateDialog = within(dialog).getByRole("dialog", { name: "Add date" });
    expect(within(dateDialog).getByLabelText("New task date")).toHaveFocus();
    await userEvent.click(within(dateDialog).getByRole("button", { name: "Cancel" }));
    expect(shortcuts.getByRole("button", { name: "Date" })).toBeInTheDocument();
  });

  it("reveals and focuses the subtask editor from the Subtasks shortcut", async () => {
    renderApp(baseApi([task({ id: "task-1", title: "Plan release" })]));
    await userEvent.click(await screen.findByRole("link", { name: "Plan release" }));
    const dialog = screen.getByRole("dialog", { name: "Task details: Plan release" });
    const shortcutButtons = within(
      dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement,
    ).getAllByRole("button");
    expect(shortcutButtons.slice(0, 3).map((button) => button.textContent?.trim())).toEqual([
      "Labels",
      "Date",
      "Subtasks",
    ]);
    expect(shortcutButtons.slice(0, 3).every((button) => button.querySelector("svg") !== null)).toBe(true);
    expect(dialog.querySelector(".task-subtasks-card")).toHaveClass("task-subtasks-hidden");
    await userEvent.click(within(dialog).getByRole("button", { name: "Subtasks" }));
    expect(within(dialog).getByLabelText("New subtask title")).toHaveFocus();
    expect(dialog.querySelector(".task-subtasks-card")).toHaveClass("task-subtasks-open");
    expect(within(dialog).queryByRole("button", { name: "Subtasks" })).not.toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete all subtasks and hide section" }),
    );
    expect(within(dialog).getByRole("button", { name: "Subtasks" })).toBeInTheDocument();
  });

  it("deletes existing subtasks when their mobile section is closed", async () => {
    let childDeleted = false;
    const child = task({ id: "child-1", title: "Write tests", parentId: "task-1" });
    const parentWithChild = task({ id: "task-1", title: "Plan release", children: [child] });
    const parentWithoutChild = task({ id: "task-1", title: "Plan release" });
    const deleteTask = vi.fn(async () => {
      childDeleted = true;
    });
    const api = {
      ...baseApi([parentWithChild]),
      listTasks: async () => [childDeleted ? parentWithoutChild : parentWithChild],
      deleteTask,
    };
    renderApp(api);
    await userEvent.click(await screen.findByRole("link", { name: "Plan release" }));
    const dialog = screen.getByRole("dialog", { name: "Task details: Plan release" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete all subtasks and hide section" }),
    );
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith("child-1"));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Subtasks" })).toBeInTheDocument());
  });

  it("focuses the label input when Add labels reveals the editor", async () => {
    renderApp(baseApi([task({ id: "task-1", title: "Plan release" })]));
    await userEvent.click(await screen.findByRole("link", { name: "Plan release" }));
    const dialog = screen.getByRole("dialog", { name: "Task details: Plan release" });
    await userEvent.click(
      within(dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement).getByRole("button", {
        name: "Labels",
      }),
    );
    expect(within(dialog).getByLabelText("Labels")).toHaveFocus();
  });

  it("focuses the comment input when Add comments reveals the editor", async () => {
    renderApp(baseApi([task({ id: "task-1", title: "Plan release" })]));
    await userEvent.click(await screen.findByRole("link", { name: "Plan release" }));
    const dialog = screen.getByRole("dialog", { name: "Task details: Plan release" });
    await userEvent.click(
      within(dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement).getByRole("button", {
        name: "Comments",
      }),
    );
    expect(within(dialog).getByLabelText("Add comment")).toHaveFocus();
  });

  it("removes labels, comments, and date when their mobile sections are closed", async () => {
    const updateTask = vi.fn(
      async (id: string, patch: Parameters<ApplicationApi["updateTask"]>[1]): Promise<Task> =>
        task({
          id,
          title: "Plan release",
          labels: patch.labels ?? ["work"],
          comments:
            patch.comments === undefined
              ? [{ id: "comment-1", body: "Note", createdAt: "2026-01-01T00:00:00.000Z" }]
              : savedComments(patch.comments),
          dueDate: patch.dueDate === null ? null : "2026-01-03",
        }),
    );
    renderApp({
      ...baseApi([
        task({
          id: "task-1",
          title: "Plan release",
          labels: ["work"],
          comments: [{ id: "comment-1", body: "Note", createdAt: "2026-01-01T00:00:00.000Z" }],
          dueDate: "2026-01-03",
        }),
      ]),
      updateTask,
    });
    await userEvent.click(await screen.findByRole("link", { name: "Plan release" }));
    const dialog = screen.getByRole("dialog", { name: "Task details: Plan release" });

    await userEvent.click(within(dialog).getByRole("button", { name: "Remove all labels and hide section" }));
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("task-1", { labels: [] }));
    await waitFor(() =>
      expect(
        within(dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement).getByRole("button", {
          name: "Labels",
        }),
      ).toBeInTheDocument(),
    );

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove all comments and hide section" }),
    );
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("task-1", { comments: [] }));
    await waitFor(() =>
      expect(
        within(dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement).getByRole("button", {
          name: "Comments",
        }),
      ).toBeInTheDocument(),
    );

    await userEvent.click(within(dialog).getByRole("button", { name: "Remove date and hide section" }));
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("task-1", { dueDate: null }));
    await waitFor(() =>
      expect(
        within(dialog.querySelector(".task-details-mobile-shortcuts") as HTMLElement).getByRole("button", {
          name: "Date",
        }),
      ).toBeInTheDocument(),
    );
  });
});
