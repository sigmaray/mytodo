import type { TaskNode } from "@todoist-clone/domain";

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
