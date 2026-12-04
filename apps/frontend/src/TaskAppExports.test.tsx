import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Section, Task } from "@todoist-clone/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi, project, renderApp, section, task } from "./AppTestSupport";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("TaskApp", () => {
  it("calls update and delete handlers", async () => {
    const updateTask = vi.fn(
      async (id: string, patch: { title?: string }): Promise<Task> =>
        task({ id, title: patch.title ?? "Plan MVP" }),
    );
    const deleteTask = vi.fn(async () => undefined);

    renderApp({
      ...baseApi([task({ id: "1", title: "Plan MVP" })]),
      updateTask,
      deleteTask,
    });

    await screen.findByText("Plan MVP");
    await userEvent.click(screen.getByRole("button", { name: "Edit task Plan MVP" }));
    const titleInput = screen.getByLabelText("Edit Plan MVP") as HTMLInputElement;
    expect(titleInput).toHaveFocus();
    expect(titleInput.selectionStart).toBe("Plan MVP".length);
    expect(titleInput.selectionEnd).toBe("Plan MVP".length);
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Plan MVP carefully");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("1", { title: "Plan MVP carefully" }));

    await userEvent.click(screen.getByRole("button", { name: "Delete task Plan MVP" }));

    expect(window.confirm).toHaveBeenCalledWith("Delete task “Plan MVP” and its subtasks?");
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith("1"));
  });

  it("does not delete when the confirmation is declined", async () => {
    const deleteTask = vi.fn(async () => undefined);
    vi.mocked(window.confirm).mockReturnValue(false);

    renderApp({ ...baseApi([task({ id: "1", title: "Plan MVP" })]), deleteTask });
    await screen.findByText("Plan MVP");
    await userEvent.click(screen.getByRole("button", { name: "Delete task Plan MVP" }));

    expect(window.confirm).toHaveBeenCalled();
    expect(deleteTask).not.toHaveBeenCalled();
  });

  it("skips delete confirmation when the preference is disabled", async () => {
    const deleteTask = vi.fn(async () => undefined);
    const api = {
      ...baseApi([task({ id: "1", title: "Plan MVP" })]),
      getSettings: async () => ({ confirmDelete: false, accessMode: "password" as const, username: "admin" }),
      deleteTask,
    };

    renderApp(api);
    await screen.findByText("Plan MVP");
    await userEvent.click(screen.getByRole("button", { name: "Delete task Plan MVP" }));

    expect(window.confirm).not.toHaveBeenCalled();
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith("1"));
  });

  it("assigns a task to a project while editing", async () => {
    const updateTask = vi.fn(
      async (id: string, patch: { title?: string }): Promise<Task> =>
        task({ id, title: patch.title ?? "Plan MVP" }),
    );
    const moveTask = vi.fn(
      async (
        id: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> => task({ id, title: "Plan MVP", projectId, sectionId, parentId }),
    );

    renderApp({
      ...baseApi([task({ id: "1", title: "Plan MVP" })]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
      updateTask,
      moveTask,
    });

    await screen.findByText("Plan MVP");
    await userEvent.click(screen.getByRole("button", { name: "Edit task Plan MVP" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Move Plan MVP to" }));
    await userEvent.click(screen.getByRole("option", { name: "Roadmap" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("1", { title: "Plan MVP" }));
    await waitFor(() => expect(moveTask).toHaveBeenCalledWith("1", "project-1", null, null, null, null));
  });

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

  it("previews markdown for the current task list", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderApp(baseApi([task({ id: "1", title: "Plan MVP", completed: true })]));

    await screen.findByText("Plan MVP");
    expect(screen.queryByText("P1")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Export$/ }));
    expect(await screen.findByRole("dialog", { name: "Export options" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview markdown" }));

    expect(await screen.findByRole("dialog", { name: "Markdown preview" })).toBeInTheDocument();
    expect(screen.getByText(/- \[x\] Plan MVP/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy markdown" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("- [x] Plan MVP"));
    expect(
      await within(screen.getByRole("dialog", { name: "Markdown preview" })).findByRole("status"),
    ).toHaveTextContent("Markdown copied");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Markdown preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Export options" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Export options" })).not.toBeInTheDocument();
  });

  it("downloads the three scoped document formats and shows download icons on ZIP actions", async () => {
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:export"), revokeObjectURL: vi.fn() });
    const clickLink = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    renderApp(baseApi([task({ id: "download-task", title: "Download task" })]));

    await screen.findByText("Download task");
    await userEvent.click(screen.getByRole("button", { name: /^Export$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Export options" });
    for (const label of ["Download markdown", "Download advanced markdown", "Download JSON"]) {
      const button = within(dialog).getByRole("button", { name: label });
      expect(button.querySelector("svg.lucide-download")).toBeInTheDocument();
      await userEvent.click(button);
    }
    for (const label of ["Advanced markdown with attachments (ZIP)", "JSON with attachments (ZIP)"]) {
      expect(
        within(dialog).getByRole("button", { name: label }).querySelector("svg.lucide-download"),
      ).toBeInTheDocument();
    }
    expect(clickLink).toHaveBeenCalledTimes(3);
  });

  it("previews JSON scoped to the currently open project with its complete task data", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    window.history.replaceState({}, "", "/?project=project-1");
    const projectTask = task({
      id: "project-task",
      title: "Project task",
      description: "Detailed project note",
      projectId: "project-1",
      sectionId: "section-1",
      dueDate: "2026-12-04",
      labels: ["planning"],
      comments: [
        {
          id: "project-comment",
          body: "Project comment",
          createdAt: "2026-10-22T10:00:00.000Z",
        },
      ],
    });
    const api = {
      ...baseApi([task({ id: "inbox-task", title: "Inbox only" }), projectTask]),
      listProjects: async () => [
        project({ id: "project-1", title: "Roadmap", description: "Roadmap details" }),
      ],
      listSections: async () => [section({ id: "section-1", title: "Milestone", projectId: "project-1" })],
    };
    renderApp(api);

    await screen.findByText("Project task");
    await userEvent.click(screen.getByRole("button", { name: /^Export$/ }));
    expect(await screen.findByRole("dialog", { name: "Export options" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview JSON" }));
    const jsonDialog = await screen.findByRole("dialog", { name: "JSON preview" });
    const jsonText = jsonDialog.querySelector("pre")?.textContent;
    if (jsonText === null || jsonText === undefined) throw new Error("Missing scoped JSON preview");
    await userEvent.click(within(jsonDialog).getByRole("button", { name: "Copy JSON" }));
    expect(writeText).toHaveBeenCalledWith(jsonText);
    expect(await within(jsonDialog).findByRole("status")).toHaveTextContent("JSON copied");
    const exported = JSON.parse(jsonText) as {
      scope: { type: string; title: string };
      project: {
        description: string;
        sections: Array<{ title: string }>;
        tasks: Array<{
          description: string;
          dueDate: string;
          labels: Array<string>;
          comments: Array<{ body: string }>;
        }>;
      };
      inbox: unknown;
      comments: Array<{ body: string }>;
      dates: Array<{ dueDate: string }>;
    };
    expect(exported.scope).toEqual({ type: "project", id: "project-1", title: "Roadmap" });
    expect(exported.inbox).toBeNull();
    expect(exported.project).toMatchObject({
      description: "Roadmap details",
      sections: [expect.objectContaining({ title: "Milestone" })],
      tasks: [
        expect.objectContaining({
          description: "Detailed project note",
          dueDate: "2026-12-04",
          labels: ["planning"],
          comments: [expect.objectContaining({ body: "Project comment" })],
        }),
      ],
    });
    expect(exported.comments).toEqual([expect.objectContaining({ body: "Project comment" })]);
    expect(exported.dates).toEqual([expect.objectContaining({ dueDate: "2026-12-04" })]);
    expect(jsonText).not.toContain("Inbox only");
    fireEvent.keyDown(jsonDialog, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Export options" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview advanced markdown" }));
    const advancedMarkdown =
      screen.getByRole("dialog", { name: "Advanced markdown preview" }).querySelector("pre")?.textContent ??
      "";
    expect(advancedMarkdown).toContain("**Description:** Roadmap details");
    expect(advancedMarkdown).toContain("**Description:** Detailed project note");
    expect(advancedMarkdown).toContain("**Due date:** 2026-12-04");
    expect(advancedMarkdown).toContain("**Labels:** `planning`");
    expect(advancedMarkdown).toContain("Project comment");
  });

  it("exports a complete JSON document and previews all Markdown on the Export page", async () => {
    window.history.replaceState({}, "", "/export");
    const inboxTask = task({
      id: "inbox-task",
      title: "All tasks note",
      description: "Task description",
      dueDate: "2026-11-18",
      labels: ["important"],
      comments: [{ id: "comment-1", body: "Task comment", createdAt: "2026-10-22T10:00:00.000Z" }],
    });
    const subprojectTask = task({
      id: "subproject-task",
      title: "Subproject task",
      projectId: "project-2",
    });
    const api = {
      ...baseApi([inboxTask, subprojectTask]),
      getInboxDescription: async () => "Inbox description",
      listProjects: async () => [
        project({ id: "project-1", title: "Roadmap", description: "Project description" }),
        project({ id: "project-2", title: "Research", parentId: "project-1" }),
      ],
      listSections: async () => [section({ id: "section-1", title: "Later", projectId: "project-1" })],
    };
    renderApp(api);

    expect(await screen.findByRole("heading", { name: "Export" })).toBeInTheDocument();
    const navigation = within(screen.getByLabelText("Navigation"));
    expect(navigation.queryByRole("button", { name: "Export all ZIP" })).not.toBeInTheDocument();
    expect(navigation.queryByRole("button", { name: "Export all markdown" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview all markdown" }));
    expect(await screen.findByRole("dialog", { name: "Markdown preview" })).toBeInTheDocument();
    expect(screen.getByText(/- \[ \] All tasks note/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    await userEvent.click(screen.getByRole("button", { name: "Preview all advanced markdown" }));
    const advancedDialog = await screen.findByRole("dialog", { name: "Advanced markdown preview" });
    const advancedText = advancedDialog.querySelector("pre")?.textContent ?? "";
    expect(advancedText).toContain("**Description:** Inbox description");
    expect(advancedText).toContain("**Description:** Task description");
    expect(advancedText).toContain("**Due date:** 2026-11-18");
    expect(advancedText).toContain("**Labels:** `important`");
    expect(advancedText).toContain("Task comment");
    expect(advancedText).toContain("## Roadmap / Research");
    expect(advancedText).toContain("- [ ] Subproject task");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));

    await userEvent.click(screen.getByRole("button", { name: "Preview all JSON" }));
    const jsonDialog = await screen.findByRole("dialog", { name: "JSON preview" });
    const jsonText = jsonDialog.querySelector("pre")?.textContent;
    if (jsonText === null || jsonText === undefined) throw new Error("Missing JSON preview content");
    const exported = JSON.parse(jsonText) as {
      inbox: {
        description: string;
        tasks: Array<{
          description: string;
          dueDate: string;
          comments: Array<{ body: string }>;
        }>;
      };
      projects: Array<{ id: string; description: string; sections: Array<{ title: string }> }>;
      sections: Array<{ title: string }>;
      dates: Array<{ dueDate: string }>;
      comments: Array<{ body: string }>;
    };
    expect(exported.inbox.description).toBe("Inbox description");
    expect(exported.inbox.tasks[0]).toMatchObject({
      description: "Task description",
      dueDate: "2026-11-18",
      comments: [expect.objectContaining({ body: "Task comment" })],
    });
    expect(exported.projects[0]).toMatchObject({
      description: "Project description",
      sections: [expect.objectContaining({ title: "Later" })],
    });
    expect(exported.projects[1]).toMatchObject({ id: "project-2", parentId: "project-1" });
    expect(exported.sections).toEqual([expect.objectContaining({ title: "Later" })]);
    expect(exported.dates).toEqual([expect.objectContaining({ dueDate: "2026-11-18" })]);
    expect(exported.comments).toEqual([expect.objectContaining({ body: "Task comment" })]);
  });
});
