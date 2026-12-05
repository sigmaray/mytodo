import type { Project, ProjectId, Section, SectionId, TaskNode } from "@todoist-clone/domain";
import type { DragEvent } from "react";

/**
 * Cursor position relative to a task during a drag.
 *
 * @typedef {"before" | "inside" | "after" | "outdent"} DragPlacement
 */
export type DragPlacement = "before" | "inside" | "after" | "outdent";

/** Special Inbox identifier used when selecting a task placement. */
export const inboxPlacement = "inbox";
/**
 * Encodes a project as a string placement identifier.
 *
 * @param {ProjectId} id
 */
export const projectPlacement = (id: ProjectId) => `project:${id}`;

/** Builds a shareable URL that opens the task in its project or Inbox.
 * @param task Task identity and project placement.
 * @returns Canonical URL for the task details dialog.
 */
export const taskDetailsUrl = (task: Pick<TaskNode, "id" | "projectId">): string => {
  const params = new URLSearchParams();
  if (task.projectId !== null) params.set("project", task.projectId);
  params.set("task", task.id);
  return `/?${params.toString()}`;
};

/**
 * Encodes a section as a string placement identifier.
 *
 * @param {SectionId} id
 */
export const sectionPlacement = (id: SectionId) => `section:${id}`;

/**
 * Returns the list identifier for the list containing a task.
 *
 * @param {TaskNode} task
 */
export const taskPlacement = (task: TaskNode) =>
  task.sectionId !== null
    ? sectionPlacement(task.sectionId)
    : task.projectId !== null
      ? projectPlacement(task.projectId)
      : inboxPlacement;

/** A selectable Inbox, project, or section destination.
 * @property {string} value Encoded destination identifier.
 * @property {string} label Destination name displayed to the user.
 * @property {number} indentLevel Visual nesting depth in the location menu.
 */
export type PlacementOption = {
  value: string;
  label: string;
  indentLevel: number;
};

/** Counts a project's ancestors while stopping safely if malformed data contains a cycle.
 * @param {Project} project Project whose depth is measured.
 * @param {Array<Project>} projects Projects available for resolving ancestors.
 * @returns {number} Number of ancestors above the project.
 */
const projectAncestorCount = (project: Project, projects: Array<Project>): number => {
  let parentId = project.parentId;
  let ancestorCount = 0;
  const visited = new Set<ProjectId>([project.id]);

  while (parentId !== null && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = projects.find((candidate) => candidate.id === parentId);
    if (parent === undefined) break;
    ancestorCount += 1;
    parentId = parent.parentId;
  }

  return ancestorCount;
};

/**
 * Parses a placement identifier to determine the destination project or section.
 *
 * @param {string} placement
 * @param {Array<Section>} sections
 * @returns {{ projectId: ProjectId | null; sectionId: SectionId | null }}
 */
export const parsePlacement = (
  placement: string,
  sections: Array<Section>,
): { projectId: ProjectId | null; sectionId: SectionId | null } => {
  /** Resolve the project from the section record because it is not encoded in the string ID. */
  if (placement.startsWith("project:")) {
    return { projectId: placement.slice("project:".length), sectionId: null };
  }

  if (placement.startsWith("section:")) {
    const sectionId = placement.slice("section:".length);
    return {
      projectId: sections.find((section) => section.id === sectionId)?.projectId ?? null,
      sectionId,
    };
  }

  return { projectId: null, sectionId: null };
};

/**
 * Builds sorted options for all available task creation placements.
 *
 * @param {Array<Project>} projects
 * @param {Array<Section>} sections
 * @returns {Array<PlacementOption>} Destinations with their visual nesting depth.
 */
export const createPlacementOptions = (
  projects: Array<Project>,
  sections: Array<Section>,
): Array<PlacementOption> =>
  [
    { value: inboxPlacement, label: "Inbox", indentLevel: 0 },
    ...sections.map((section) => {
      const project = projects.find((candidate) => candidate.id === section.projectId);
      const projectTitle = section.projectId === null ? "Inbox" : (project?.title ?? "Project");
      return {
        value: sectionPlacement(section.id),
        label: `${projectTitle} / ${section.title}`,
        indentLevel: project === undefined ? 1 : 2 + projectAncestorCount(project, projects),
      };
    }),
    ...projects.map((project) => ({
      value: projectPlacement(project.id),
      label: project.title,
      indentLevel: 1 + projectAncestorCount(project, projects),
    })),
  ].sort(
    (left, right) =>
      left.label.localeCompare(right.label, undefined, { sensitivity: "base" }) ||
      left.value.localeCompare(right.value),
  );

/**
 * Finds a tree node by ID, including tasks at any nesting depth.
 *
 * @param {Array<TaskNode>} tasks
 * @param {string} id
 * @returns {TaskNode | null}
 */
export const findTaskNode = (tasks: Array<TaskNode>, id: string): TaskNode | null =>
  tasks.reduce<TaskNode | null>(
    (found, task) => found ?? (task.id === id ? task : findTaskNode(task.children, id)),
    null,
  );

/**
 * Keeps tasks that match a predicate together with their original descendants.
 *
 * @param {Array<TaskNode>} tasks
 * @param {(task: TaskNode) => boolean} predicate
 * @returns {Array<TaskNode>}
 */
export const filterTaskTree = (
  tasks: Array<TaskNode>,
  predicate: (task: TaskNode) => boolean,
): Array<TaskNode> =>
  tasks.flatMap((task) => {
    if (predicate(task)) return [task];
    return filterTaskTree(task.children, predicate);
  });

/**
 * Checks whether a task subtree contains a node with the specified ID.
 *
 * @param {TaskNode} task
 * @param {string} id
 * @returns {boolean}
 */
export const hasDescendant = (task: TaskNode, id: string): boolean =>
  task.children.some((child) => child.id === id || hasDescendant(child, id));

/**
 * Computes a drop placement from the cursor coordinates and task row indentation.
 *
 * @param {DragEvent<HTMLElement>} event
 * @returns {DragPlacement}
 */
export const dragPlacementFromEvent = (event: DragEvent<HTMLElement>): DragPlacement => {
  /** Synthetic events and rows without layout may not have usable coordinates or dimensions. */
  const { top, left, height } = event.currentTarget.getBoundingClientRect();
  const pointerX = Number.isFinite(event.clientX) ? event.clientX : left;
  const pointerY = Number.isFinite(event.clientY) ? event.clientY : 0;
  const virtualY = Number.isFinite(height) && height > 0 ? null : pointerY;
  const y = pointerY - (Number.isFinite(top) ? top : 0);
  const indent = Number.parseFloat(event.currentTarget.style.paddingLeft || "0");
  const depth = Number.parseInt(event.currentTarget.dataset.taskDepth ?? "0", 10);

  if ((Number.isFinite(left) && pointerX < left - 18) || (pointerX <= 0 && (indent > 0 || depth > 0))) {
    return "outdent";
  }

  if (virtualY !== null) {
    return virtualY < 35 ? "before" : virtualY > 65 ? "after" : "inside";
  }

  return y < height * 0.35 ? "before" : y > height * 0.65 ? "after" : "inside";
};
