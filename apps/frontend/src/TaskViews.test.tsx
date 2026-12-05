import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TaskNode } from "@todoist-clone/domain";
import { baseApi, renderApp, savedComments, task } from "./AppTestSupport";
import type { ApplicationApi } from "./api";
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

describe("Dates and Labels task views", () => {
  afterEach(() => window.history.replaceState({}, "", "/"));

  it("shows Inbox due dates in regular or overdue colors", async () => {
    /** Formats a day relative to the user's local calendar date.
     * @param offsetDays Number of calendar days from today.
     * @returns Local ISO date used as a task due date.
     */
    const localDate = (offsetDays: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offsetDays);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    };
    renderApp(
      baseApi([
        task({ id: "overdue-inbox", title: "Overdue Inbox task", dueDate: localDate(-1) }),
        task({ id: "upcoming-inbox", title: "Upcoming Inbox task", dueDate: localDate(1) }),
      ]),
    );

    expect(await screen.findByRole("link", { name: "Overdue Inbox task" })).toBeInTheDocument();
    expect(document.querySelector(`time[datetime="${localDate(-1)}"]`)).toHaveClass("task-due-date-overdue");
    expect(document.querySelector(`time[datetime="${localDate(1)}"]`)).toHaveClass("task-due-date-upcoming");
  });

  it("shows dated tasks and their labels with links into the label filter", async () => {
    window.history.replaceState({}, "", "/dates");
    const today = new Date();
    const isoDate = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const overdueDate = isoDate(yesterday);
    const todayDate = isoDate(today);
    const upcomingDate = isoDate(tomorrow);
    const datedParent = task({
      id: "dated",
      title: "Dated note",
      dueDate: overdueDate,
      labels: ["work"],
      children: [task({ id: "undated-child", title: "Undated child", parentId: "dated" })],
    });
    renderApp(
      baseApi([
        datedParent,
        task({ id: "today-task", title: "Today task", dueDate: todayDate }),
        task({ id: "upcoming-task", title: "Upcoming task", dueDate: upcomingDate }),
        task({ id: "plain", title: "No date" }),
      ]),
    );

    expect(await screen.findByRole("link", { name: "Dated note" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Undated child" })).toBeInTheDocument();
    expect(screen.queryByText("No date")).not.toBeInTheDocument();
    const overdueTime = document.querySelector(`time[datetime="${overdueDate}"]`);
    const todayTime = document.querySelector(`time[datetime="${todayDate}"]`);
    const upcomingTime = document.querySelector(`time[datetime="${upcomingDate}"]`);
    expect(overdueTime).toHaveClass("task-due-date-overdue");
    expect(overdueTime).toHaveTextContent(overdueDate);
    expect(overdueTime?.querySelector("svg")).not.toBeNull();
    expect(todayTime).toHaveClass("task-due-date-upcoming");
    expect(todayTime).toHaveTextContent("today");
    expect(upcomingTime).toHaveClass("task-due-date-upcoming");
    expect(upcomingTime).toHaveTextContent(upcomingDate);
    expect(screen.getByRole("link", { name: "work" })).toHaveAttribute("href", "/labels?label=work");
  });

  it("filters the Dates list by overdue, today, and upcoming dates", async () => {
    window.history.replaceState({}, "", "/dates");
    const today = new Date();
    const isoDate = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    let storedTasks: Array<TaskNode> = [];
    let nextTaskId = 0;
    const api = {
      ...baseApi([]),
      listTasks: async () => storedTasks,
      createTask: async (
        title: string,
        projectId: string | null,
        sectionId: string | null,
        parentId: string | null,
      ) => {
        const created = task({ id: `date-filter-${nextTaskId++}`, title, projectId, sectionId, parentId });
        storedTasks = [...storedTasks, created];
        return created;
      },
      updateTask: async (id: string, patch: Parameters<ApplicationApi["updateTask"]>[1]) => {
        const current = storedTasks.find((item) => item.id === id);
        if (current === undefined) throw new Error(`Unknown task ${id}`);
        const { comments, ...fields } = patch;
        const updated = task({
          ...current,
          ...fields,
          ...(comments === undefined ? {} : { comments: savedComments(comments) }),
        });
        storedTasks = storedTasks.map((item) => (item.id === id ? updated : item));
        return updated;
      },
    };
    renderApp(api);

    const createTaskInApp = async (title: string, dueDate: string | null) => {
      await userEvent.click(screen.getByRole("button", { name: "Add task Q" }));
      const addDialog = screen.getByRole("dialog", { name: "Add task" });
      await userEvent.type(within(addDialog).getByLabelText("New task title"), title);
      if (dueDate !== null) {
        await userEvent.click(within(addDialog).getByRole("button", { name: /Add date/ }));
        const dateDialog = screen.getByRole("dialog", { name: "Add date" });
        await userEvent.type(within(dateDialog).getByLabelText("New task date"), dueDate);
        await userEvent.click(within(dateDialog).getByRole("button", { name: "Set date" }));
      }
      await userEvent.click(within(addDialog).getByRole("button", { name: /^Add task$/ }));
    };

    await createTaskInApp("Overdue task", isoDate(yesterday));
    await createTaskInApp("Today task", isoDate(today));
    await createTaskInApp("Upcoming task", isoDate(tomorrow));
    await createTaskInApp("Undated task", null);

    const datesTasks = screen.getByRole("region", { name: "Dates tasks" });
    const taskButton = (title: string) =>
      within(datesTasks).getByRole("link", { name: new RegExp(`^${title}$`) });
    const expectVisibleTasks = (...titles: Array<string>) =>
      titles.forEach((title) => expect(taskButton(title)).toBeInTheDocument());
    const expectHiddenTasks = (...titles: Array<string>) =>
      titles.forEach((title) =>
        expect(
          within(datesTasks).queryByRole("link", { name: new RegExp(`^${title}$`) }),
        ).not.toBeInTheDocument(),
      );

    expect(storedTasks.map((item) => [item.title, item.dueDate])).toEqual([
      ["Overdue task", isoDate(yesterday)],
      ["Today task", isoDate(today)],
      ["Upcoming task", isoDate(tomorrow)],
      ["Undated task", null],
    ]);
    expectVisibleTasks("Overdue task", "Today task", "Upcoming task");
    expectHiddenTasks("Undated task");

    await userEvent.click(within(datesTasks).getByRole("button", { name: /^Overdue$/ }));
    expectVisibleTasks("Overdue task");
    expectHiddenTasks("Today task", "Upcoming task", "Undated task");

    await userEvent.click(within(datesTasks).getByRole("button", { name: /^Today$/ }));
    expectVisibleTasks("Today task");
    expectHiddenTasks("Overdue task", "Upcoming task", "Undated task");

    await userEvent.click(within(datesTasks).getByRole("button", { name: /^Upcoming$/ }));
    expectVisibleTasks("Upcoming task");
    expectHiddenTasks("Overdue task", "Today task", "Undated task");

    await userEvent.click(within(datesTasks).getByRole("button", { name: /^All$/ }));
    expectVisibleTasks("Overdue task", "Today task", "Upcoming task");
    expectHiddenTasks("Undated task");

    await userEvent.click(within(datesTasks).getByRole("button", { name: "Calendar" }));
    expect(screen.queryByRole("navigation", { name: "Filter dated tasks" })).not.toBeInTheDocument();
  });

  it("renders a complete navigable month calendar with a visible today marker", async () => {
    window.history.replaceState({}, "", "/dates");
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const currentMonth = today.slice(0, 7);
    renderApp(baseApi([task({ id: "today-task", title: "Scheduled today", dueDate: today })]));

    await userEvent.click(await screen.findByRole("button", { name: "Calendar" }));
    fireEvent.change(screen.getByLabelText("Calendar month"), { target: { value: currentMonth } });

    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(screen.getAllByRole("gridcell")).toHaveLength(42);
    const todayCell = screen.getByLabelText(`Tasks for ${today}`);
    expect(todayCell).toHaveClass("today");
    expect(within(todayCell).getByRole("button", { name: "Scheduled today" })).toBeInTheDocument();
    expect(within(todayCell).getByText("Inbox")).toBeInTheDocument();

    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const expectedNextMonth = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByLabelText("Calendar month")).toHaveValue(expectedNextMonth);
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByLabelText("Calendar month")).toHaveValue(currentMonth);
  });

  it("filters tasks by selected label across the complete task list", async () => {
    window.history.replaceState({}, "", "/labels?label=work");
    const labeledParent = task({
      id: "match",
      title: "Project task",
      projectId: "p1",
      labels: ["work"],
      children: [
        task({
          id: "other-child",
          title: "Other label child",
          parentId: "match",
          labels: ["home"],
        }),
      ],
    });
    renderApp(baseApi([labeledParent, task({ id: "other", title: "Other label", labels: ["home"] })]));

    expect(await screen.findByRole("link", { name: "Project task" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Other label child" })).toBeInTheDocument();
    expect(screen.queryByText("Other label")).not.toBeInTheDocument();
  });
});
