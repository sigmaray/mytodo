import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Project, Section, Task } from "@todoist-clone/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi, dragTask, project, renderApp, section, task } from "./AppTestSupport";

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
  it("deletes selected roots with the existing confirmation and their subtasks", async () => {
    const deleteTask = vi.fn(async () => undefined);
    renderApp({
      ...baseApi([
        task({
          id: "root",
          title: "Parent",
          children: [task({ id: "child", title: "Child", parentId: "root" })],
        }),
      ]),
      deleteTask,
    });

    await screen.findByText("Parent");
    await userEvent.click(screen.getByRole("button", { name: "Select tasks" }));
    await userEvent.click(screen.getByRole("link", { name: "Parent" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Delete selected tasks" })[0]!);

    expect(window.confirm).toHaveBeenCalledWith("Delete 1 selected task and all their subtasks?");
    await waitFor(() => expect(deleteTask).toHaveBeenCalledTimes(1));
    expect(deleteTask).toHaveBeenCalledWith("root");
  });

  it("shows a created project from the create response", async () => {
    const createProject = vi.fn(
      async (title: string): Promise<Project> => project({ id: "project-1", title }),
    );

    renderApp({
      ...baseApi([]),
      listProjects: async () => [],
      createProject,
    });

    await userEvent.click(screen.getByRole("button", { name: "Add project" }));
    await userEvent.type(screen.getByLabelText("Project title"), "Roadmap");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(createProject).toHaveBeenCalledWith("Roadmap", null));
    expect(await screen.findByRole("link", { name: "Roadmap" })).toBeInTheDocument();
  });

  it("updates and deletes projects from the sidebar", async () => {
    const updateProject = vi.fn(
      async (id: string, patch: { title?: string; description?: string }): Promise<Project> =>
        project({ id, title: patch.title ?? "Roadmap", description: patch.description ?? "" }),
    );
    const deleteProject = vi.fn(async () => undefined);

    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
      updateProject,
      deleteProject,
    });

    await screen.findByRole("link", { name: "Roadmap" });
    await userEvent.click(screen.getByLabelText("Project menu Roadmap"));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByRole("button", { name: "Save project" });
    const editInput = screen.getAllByLabelText("Project title").at(0) as HTMLInputElement | undefined;

    if (editInput === undefined) {
      throw new Error("Missing project edit input");
    }

    expect(editInput.selectionStart).toBe("Roadmap".length);
    expect(editInput.selectionEnd).toBe("Roadmap".length);
    await userEvent.clear(editInput);
    await userEvent.type(editInput, "Launch plan");
    await userEvent.click(screen.getByRole("button", { name: "Save project" }));

    await waitFor(() => expect(updateProject).toHaveBeenCalledWith("project-1", { title: "Launch plan" }));

    await userEvent.click(screen.getByLabelText("Project menu Launch plan"));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteProject).toHaveBeenCalledWith("project-1"));
  });

  it("renames the selected project inline from its heading", async () => {
    const updateProject = vi.fn(
      async (id: string, patch: { title?: string; description?: string }): Promise<Project> =>
        project({ id, title: patch.title ?? "Roadmap", description: patch.description ?? "" }),
    );
    window.history.replaceState({}, "", "/?project=project-1");
    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
      updateProject,
    });

    await screen.findByRole("heading", { name: "Roadmap" });
    await userEvent.click(screen.getByRole("button", { name: "Edit project name" }));
    const input = screen.getByRole("textbox", { name: "Project title" }) as HTMLInputElement;
    expect(input.selectionStart).toBe("Roadmap".length);
    expect(input.selectionEnd).toBe("Roadmap".length);
    await userEvent.clear(input);
    await userEvent.type(input, "Launch plan");
    await userEvent.keyboard("{Enter}");

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith("project-1", { id: "project-1", title: "Launch plan" }),
    );
    expect(await screen.findByRole("heading", { name: "Launch plan" })).toBeInTheDocument();
  });

  it("previews project Markdown and keeps the editor open when the preview closes", async () => {
    window.history.replaceState({}, "", "/?project=project-1");
    renderApp({
      ...baseApi([
        task({
          id: "root-task",
          title: "Plan release",
          projectId: "project-1",
          children: [
            task({
              id: "child-task",
              title: "Write tests",
              parentId: "root-task",
              projectId: "project-1",
              completed: true,
            }),
          ],
        }),
        task({ id: "section-task", title: "Ship build", projectId: "project-1", sectionId: "section-1" }),
      ]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
      listSections: async () => [section({ id: "section-1", title: "Next", projectId: "project-1" })],
    });

    await userEvent.click(await screen.findByRole("button", { name: "Edit project as Markdown" }));
    const editor = screen.getByRole("dialog", { name: "Edit project as Markdown" });
    const markdown = within(editor).getByRole("textbox", { name: "Project Markdown" });
    expect((markdown as HTMLTextAreaElement).value).toContain("# Roadmap");
    expect((markdown as HTMLTextAreaElement).value).toContain("- [ ] Plan release");
    expect((markdown as HTMLTextAreaElement).value).toContain("## Next");
    expect((markdown as HTMLTextAreaElement).value).toContain("- [ ] Ship build");
    expect(within(editor).getByRole("note")).toHaveTextContent("comments, and attachment files");

    await userEvent.click(within(editor).getByRole("button", { name: "Verify and Preview" }));
    const successToast = await screen.findByText("Markdown verified successfully.");
    expect(successToast).toBeVisible();
    expect(successToast.closest(".Toastify")?.parentElement).toBe(document.body);
    const preview = screen.getByRole("dialog", { name: "Markdown preview" });
    expect(preview).toHaveTextContent("Write tests");
    expect(preview.querySelectorAll(".task-row")).toHaveLength(3);
    expect(preview.querySelectorAll(".task-children .task-row")).toHaveLength(1);
    expect(within(preview).getByRole("heading", { name: "Next", level: 2 })).toBeInTheDocument();
    expect(preview.querySelectorAll<HTMLInputElement>('.task-row input[type="checkbox"]')[1]?.checked).toBe(
      true,
    );
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Markdown preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edit project as Markdown" })).toBeInTheDocument();
  });

  it("validates project Markdown before deleting any existing data and recreates its task tree", async () => {
    window.history.replaceState({}, "", "/?project=project-1");
    const deleteTask = vi.fn(async () => undefined);
    const deleteSection = vi.fn(async () => undefined);
    const createSection = vi.fn(async (title: string) =>
      section({ id: "new-section", title, projectId: "project-1" }),
    );
    const createTask = vi.fn(
      async (
        title: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> =>
        task({ id: `created-${createTask.mock.calls.length}`, title, projectId, sectionId, parentId }),
    );
    const patchTask = vi.fn(
      async (id: string, completed: boolean): Promise<Task> =>
        task({ id, title: "New child", completed, projectId: "project-1" }),
    );
    const originalTask = task({
      id: "old-root",
      title: "Old task",
      projectId: "project-1",
      comments: [
        { id: "old-comment", body: "Removed with replacement", createdAt: "2026-01-01T00:00:00.000Z" },
      ],
    });
    renderApp({
      ...baseApi([originalTask]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
      listSections: async () => [
        section({ id: "old-section", title: "Old section", projectId: "project-1" }),
      ],
      deleteTask,
      deleteSection,
      createSection,
      createTask,
      patchTask,
    });

    await userEvent.click(await screen.findByRole("button", { name: "Edit project as Markdown" }));
    const editor = screen.getByRole("dialog", { name: "Edit project as Markdown" });
    const markdown = within(editor).getByRole("textbox", { name: "Project Markdown" });
    await userEvent.clear(markdown);
    fireEvent.change(markdown, { target: { value: "# Roadmap\n\nnot a task" } });
    await userEvent.click(within(editor).getByRole("button", { name: "Verify and Preview" }));
    expect(await within(editor).findByRole("alert")).toHaveTextContent(
      "use “- [ ] Task” or “## Section” syntax",
    );
    expect(screen.queryByRole("dialog", { name: "Markdown preview" })).not.toBeInTheDocument();
    await userEvent.click(within(editor).getByRole("button", { name: "Verify and Save" }));
    expect(await within(editor).findByRole("alert")).toHaveTextContent(
      "use “- [ ] Task” or “## Section” syntax",
    );
    expect(deleteTask).not.toHaveBeenCalled();
    expect(deleteSection).not.toHaveBeenCalled();

    fireEvent.change(markdown, {
      target: {
        value: "# Roadmap\n\n- [ ] New root\n  - [x] New child\n\n## New section\n\n- [ ] Section task",
      },
    });
    await userEvent.click(within(editor).getByRole("button", { name: "Verify and Save" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit project as Markdown" })).not.toBeInTheDocument(),
    );
    expect(deleteTask).toHaveBeenCalledWith("old-root");
    expect(deleteSection).toHaveBeenCalledWith("old-section");
    expect(createSection).toHaveBeenCalledWith("New section", "project-1");
    expect(createTask.mock.calls).toEqual([
      ["Section task", "project-1", "new-section", null],
      ["New root", "project-1", null, null],
      ["New child", "project-1", null, "created-2"],
    ]);
    expect(patchTask).toHaveBeenCalledWith("created-3", true);
    expect(document.querySelector(".project-markdown-error")).not.toBeInTheDocument();
    expect(await screen.findByText("Project saved successfully.")).toBeVisible();
  });

  it("saves project descriptions with Ctrl+Enter and renders their Markdown", async () => {
    const updateProject = vi.fn(
      async (id: string, patch: { title?: string; description?: string }): Promise<Project> =>
        project({ id, title: "Roadmap", description: patch.description ?? "" }),
    );
    window.history.replaceState({}, "", "/?project=project-1");
    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap", description: "**Old**" })],
      updateProject,
    });

    await userEvent.click(await screen.findByRole("button", { name: "Edit description" }));
    const descriptionInput = screen.getByLabelText("Scope description");
    expect(screen.getByText("Press Ctrl+Enter to save.")).toBeInTheDocument();
    await userEvent.clear(descriptionInput);
    await userEvent.type(descriptionInput, "## Plan{Enter}**Ship** with *care*");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith("project-1", {
        id: "project-1",
        description: "## Plan\n**Ship** with *care*",
      }),
    );
    expect(await screen.findByRole("heading", { name: "Plan" })).toBeInTheDocument();
    expect(screen.getByText("Ship")).toHaveProperty("tagName", "STRONG");
    expect(screen.getByText("care")).toHaveProperty("tagName", "EM");
  });

  it("saves, edits, and removes the Inbox description", async () => {
    let description = "";
    renderApp({
      ...baseApi([]),
      getInboxDescription: async () => description,
      updateInboxDescription: async (next) => {
        description = next;
      },
    });

    await userEvent.click(await screen.findByRole("button", { name: "Add description" }));
    await userEvent.type(screen.getByLabelText("Scope description"), "Inbox notes");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Inbox notes")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Edit description" }));
    const descriptionInput = screen.getByLabelText("Scope description") as HTMLTextAreaElement;
    expect(descriptionInput.selectionStart).toBe("Inbox notes".length);
    expect(descriptionInput.selectionEnd).toBe("Inbox notes".length);
    await userEvent.clear(descriptionInput);
    await userEvent.type(descriptionInput, "Updated notes");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Updated notes")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Delete description" }));
    expect(await screen.findByRole("button", { name: "Add description" })).toBeInTheDocument();
  });

  it("closes an open project menu with Escape and outside click", async () => {
    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
    });
    await screen.findByRole("link", { name: "Roadmap" });
    const menu = screen.getByLabelText("Project menu Roadmap").parentElement;
    if (menu === null) throw new Error("Missing project menu");

    await userEvent.click(screen.getByLabelText("Project menu Roadmap"));
    expect(within(menu).getByRole("button", { name: "Duplicate" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(menu).not.toHaveAttribute("open"));

    await userEvent.click(screen.getByLabelText("Project menu Roadmap"));
    expect(within(menu).getByRole("button", { name: "Duplicate" })).toBeVisible();
    await userEvent.click(screen.getByRole("heading", { name: "Inbox", level: 1 }));
    await waitFor(() => expect(menu).not.toHaveAttribute("open"));
  });

  it("opens the project menu upward when there is not enough room below", async () => {
    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "project-1", title: "Roadmap" })],
    });
    const summary = await screen.findByLabelText("Project menu Roadmap");
    vi.spyOn(summary, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 720,
      top: 720,
      bottom: 754,
      left: 0,
      right: 34,
      width: 34,
      height: 34,
      toJSON: () => ({}),
    });

    await userEvent.click(summary);

    expect(summary.parentElement).toHaveClass("opens-up");
  });

  it("hides project archiving controls by default and keeps archived projects visible", async () => {
    renderApp({
      ...baseApi([]),
      listProjects: async () => [project({ id: "archived-project", title: "Roadmap", archived: true })],
    });
    const roadmap = await screen.findByRole("link", { name: "Roadmap" });
    const sidebar = screen.getByRole("complementary", { name: "Navigation" });
    expect(within(sidebar).queryByRole("link", { name: "Archived projects" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Project menu Roadmap"));
    expect(within(sidebar).queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
    expect(roadmap).toBeVisible();
  });

  it("opens a duplicated project and saves its description independently", async () => {
    let projects: Array<Project> = [
      project({ id: "source", title: "Source", description: "Original notes" }),
    ];
    const updateProject = vi.fn(async (id: string, patch: { description?: string }): Promise<Project> => {
      const existing = projects.find((item) => item.id === id);
      if (existing === undefined) throw new Error("Unknown project");
      const updated = project({ ...existing, ...patch });
      projects = projects.map((item) => (item.id === id ? updated : item));
      return updated;
    });
    const duplicateProject = vi.fn(async (id: string): Promise<Project> => {
      const source = projects.find((item) => item.id === id);
      if (source === undefined) throw new Error("Unknown project");
      const duplicate = project({ ...source, id: "source-copy", title: "Source copy" });
      projects = [...projects, duplicate];
      return duplicate;
    });
    renderApp({
      ...baseApi([]),
      listProjects: async () => projects,
      updateProject,
      duplicateProject,
    });

    await userEvent.click(await screen.findByRole("link", { name: /^Source$/ }));
    await userEvent.click(screen.getByLabelText("Project menu Source"));
    await userEvent.click(screen.getByRole("button", { name: /^Duplicate$/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Source copy" })).toBeInTheDocument());
    expect(screen.getByText("Original notes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Edit description" }));
    await userEvent.clear(screen.getByLabelText("Scope description"));
    await userEvent.type(screen.getByLabelText("Scope description"), "Copy notes only");
    await userEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(screen.getByText("Copy notes only")).toBeInTheDocument());
    expect(updateProject).toHaveBeenCalledWith(
      "source-copy",
      expect.objectContaining({ description: "Copy notes only" }),
    );

    await userEvent.click(screen.getByRole("link", { name: /^Source$/ }));
    expect(await screen.findByText("Original notes")).toBeInTheDocument();
    expect(screen.queryByText("Copy notes only")).not.toBeInTheDocument();
  });

  it("creates inbox sections and moves inbox tasks into them", async () => {
    let sections = [] as Array<Section>;
    const moveTask = vi.fn(
      async (
        id: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> => task({ id, title: "Sort receipts", projectId, sectionId, parentId }),
    );

    renderApp({
      ...baseApi([task({ id: "task-1", title: "Sort receipts" })]),
      listSections: async () => sections,
      createSection: async (title) => {
        const created = section({ id: "section-1", title });
        sections = [...sections, created];

        return created;
      },
      moveTask,
    });

    await userEvent.click(screen.getByRole("button", { name: "Add section" }));
    await userEvent.type(screen.getByLabelText("Section title"), "Later");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const dataTransfer = dragTask("Sort receipts");
    fireEvent.drop(await screen.findByLabelText("Section Later"), { dataTransfer });

    await waitFor(() => expect(moveTask).toHaveBeenCalledWith("task-1", null, "section-1", null, null, null));
  });

  it("shows a created inbox section from the create response", async () => {
    const createSection = vi.fn(
      async (title: string): Promise<Section> => section({ id: "section-1", title }),
    );

    renderApp({
      ...baseApi([]),
      listSections: async () => [],
      createSection,
    });

    await userEvent.click(screen.getByRole("button", { name: "Add section" }));
    await userEvent.type(screen.getByLabelText("Section title"), "Someday");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(createSection).toHaveBeenCalledWith("Someday", null));
    expect(await screen.findByRole("heading", { name: "Someday" })).toBeInTheDocument();
  });

  it("moves tasks between inbox and projects with drag and drop", async () => {
    const moveTask = vi.fn(
      async (
        id: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ): Promise<Task> => task({ id, title: "Plan launch", projectId, sectionId, parentId }),
    );

    renderApp({
      ...baseApi([task({ id: "task-1", title: "Plan launch", projectId: "project-1" })]),
      listProjects: async () => [project({ id: "project-1", title: "Launch" })],
      moveTask,
    });

    await userEvent.click(await screen.findByRole("link", { name: "Launch" }));

    const dataTransfer = dragTask("Plan launch");
    fireEvent.drop(screen.getByRole("button", { name: "Inbox" }), { dataTransfer });

    await waitFor(() => expect(moveTask).toHaveBeenCalledWith("task-1", null, null, null, null, null));
  });

  it("highlights a project while a task is dragged over it", async () => {
    renderApp({
      ...baseApi([task({ id: "task-1", title: "Plan launch" })]),
      listProjects: async () => [project({ id: "project-1", title: "Launch" })],
    });

    await screen.findByText("Plan launch");
    const dataTransfer = dragTask("Plan launch");
    const projectButton = await screen.findByRole("link", { name: "Launch" });

    fireEvent.dragEnter(projectButton, { dataTransfer });

    expect(projectButton).toHaveClass("drop-active");
  });

  it("nests a project inside the mobile project drop target", async () => {
    const moveProject = vi.fn(
      async (id: string, parentId: string | null): Promise<Project> =>
        project({ id, title: "Source", parentId }),
    );
    renderApp({
      ...baseApi([]),
      listProjects: async () => [
        project({ id: "source", title: "Source" }),
        project({ id: "target", title: "Target" }),
      ],
      moveProject,
    });

    const sourceLink = await screen.findByRole("link", { name: "Source" });
    const targetButton = screen.getByRole("link", { name: "Target" });
    const elementFromPointDescriptor = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => targetButton),
    });
    /**
     * This synthetic touch PointerEvent has no `button` value, but dragging should still start.
     *
     * @param {number} clientY
     */
    const pointer = (clientY: number) => ({ pointerId: 1, pointerType: "touch", clientX: 100, clientY });

    try {
      fireEvent.pointerDown(sourceLink, pointer(50));
      expect(sourceLink.closest(".project-nav-row")).not.toHaveClass("project-dragging");
      fireEvent.pointerMove(sourceLink, pointer(60));
      expect(sourceLink.closest(".project-nav-row")).toHaveClass("project-dragging");
      expect(targetButton.closest(".project-nav-row")).toHaveClass("project-drop-inside");
      fireEvent.pointerUp(sourceLink, pointer(60));
      await waitFor(() => expect(moveProject).toHaveBeenCalledWith("source", "target"));
    } finally {
      if (elementFromPointDescriptor === undefined) Reflect.deleteProperty(document, "elementFromPoint");
      else Object.defineProperty(document, "elementFromPoint", elementFromPointDescriptor);
    }
  });
});

describe("TaskApp", () => {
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
});
