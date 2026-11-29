import type { Project, ProjectId } from "@todoist-clone/domain";

/**
 * Computes project depth by following parent links, bounded by the list size.
 *
 * @param {Array<Project>} projects
 * @param {Project} project
 * @returns {number}
 */
export const projectDepth = (projects: Array<Project>, project: Project): number => {
  let depth = 0;
  let parentId = project.parentId;
  while (parentId !== null && depth < projects.length) {
    const parent = projects.find((item) => item.id === parentId);
    if (parent === undefined) break;
    depth += 1;
    parentId = parent.parentId;
  }
  return depth;
};

/**
 * Checks whether a project belongs to the specified ancestor's subtree.
 *
 * @param {Array<Project>} projects
 * @param {ProjectId | null} projectId
 * @param {ProjectId} ancestorId
 * @returns {boolean}
 */
export const isProjectWithinTree = (
  projects: Array<Project>,
  projectId: ProjectId | null,
  ancestorId: ProjectId,
): boolean => {
  let currentId = projectId;
  let remaining = projects.length;
  while (currentId !== null && remaining > 0) {
    if (currentId === ancestorId) return true;
    currentId = projects.find((item) => item.id === currentId)?.parentId ?? null;
    remaining -= 1;
  }
  return false;
};

/**
 * Returns projects in tree traversal order while preserving sibling order.
 *
 * @param {Array<Project>} projects
 * @returns {Array<Project>}
 */
export const projectTreeOrder = (projects: Array<Project>): Array<Project> => {
  /**
   * Treat projects with missing parents as roots so they remain visible in the interface.
   *
   * @param {ProjectId | null} parentId
   */
  const byParent = (parentId: ProjectId | null) =>
    projects
      .filter(
        (item) =>
          item.parentId === parentId ||
          (parentId === null &&
            item.parentId !== null &&
            !projects.some((parent) => parent.id === item.parentId)),
      )
      .toSorted((a, b) => (a.lexicalOrder < b.lexicalOrder ? -1 : a.lexicalOrder > b.lexicalOrder ? 1 : 0));
  /**
   * Add each parent before its recursively sorted child projects.
   *
   * @param {ProjectId | null} parentId
   * @returns {Array<Project>}
   */
  const visit = (parentId: ProjectId | null): Array<Project> =>
    byParent(parentId).flatMap((project) => [project, ...visit(project.id)]);
  return visit(null);
};

/** Removes descendants hidden by a collapsed ancestor while preserving tree order.
 * @param {Array<Project>} projects Projects already arranged in tree traversal order.
 * @returns Projects visible in the sidebar.
 */
export const visibleProjectTree = (projects: Array<Project>): Array<Project> => {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  return projects.filter((project) => {
    const visited = new Set<ProjectId>();
    let parentId = project.parentId;
    while (parentId !== null && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = projectsById.get(parentId);
      if (parent === undefined) break;
      if (!parent.isExpanded) return false;
      parentId = parent.parentId;
    }
    return true;
  });
};
