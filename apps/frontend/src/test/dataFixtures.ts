import type { Project, TaskNode } from "@todoist-clone/domain";

/**
 * Creates a test task with safe defaults for all fields.
 *
 * @param {Partial<TaskNode> & Pick<TaskNode, "id" | "title">} values
 * @returns {TaskNode}
 */
export const task = (values: Partial<TaskNode> & Pick<TaskNode, "id" | "title">): TaskNode => ({
  description: "",
  dueDate: null,
  labels: [],
  comments: [],
  completed: false,
  parentId: null,
  projectId: null,
  sectionId: null,
  lexicalOrder: "U",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  children: [],
  ...values,
});

/**
 * Creates a project fixture with fields shared by frontend tests.
 *
 * @param {Partial<Project> & Pick<Project, "id" | "title">} values
 * @returns {Project}
 */
export const project = (values: Partial<Project> & Pick<Project, "id" | "title">): Project => ({
  description: "",
  archived: false,
  isExpanded: true,
  parentId: null,
  lexicalOrder: "U",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...values,
});
