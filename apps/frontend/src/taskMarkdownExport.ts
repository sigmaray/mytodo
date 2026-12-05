import type { Project, ProjectId, Section, TaskNode } from "@todoist-clone/domain";
import { renderAdvancedMarkdownDocument, renderTaskMarkdownDocument } from "@todoist-clone/domain";

/**
 * Builds simple Markdown for the open project or the Inbox.
 *
 * @param {string} title
 * @param {Array<TaskNode>} inboxRootTasks
 * @param {Array<Section>} sections
 * @param {Array<TaskNode>} allTasks
 * @param {ProjectId | null} targetProjectId
 * @returns The Markdown export.
 */
export const currentMarkdown = (
  title: string,
  inboxRootTasks: Array<TaskNode>,
  sections: Array<Section>,
  allTasks: Array<TaskNode>,
  targetProjectId: ProjectId | null,
) => {
  /** Separate root tasks from section tasks when exporting a project. */
  if (targetProjectId !== null) {
    return renderTaskMarkdownDocument(
      title,
      allTasks.filter((task) => task.projectId === targetProjectId && task.sectionId === null),
      sections
        .filter((section) => section.projectId === targetProjectId)
        .map((section) => ({
          title: section.title,
          tasks: allTasks.filter(
            (task) => task.projectId === targetProjectId && task.sectionId === section.id,
          ),
        })),
    );
  }

  return renderTaskMarkdownDocument(
    "Inbox",
    inboxRootTasks,
    sections
      .filter((section) => section.projectId === null)
      .map((section) => ({
        title: section.title,
        tasks: allTasks.filter((task) => task.projectId === null && task.sectionId === section.id),
      })),
  );
};

/**
 * Builds extended Markdown for the selected scope, including its description and task details.
 *
 * @param {string} title
 * @param {Array<Section>} sections
 * @param {Array<TaskNode>} allTasks
 * @param {ProjectId | null} targetProjectId
 * @param {string} description
 */
export const currentAdvancedMarkdown = (
  title: string,
  sections: Array<Section>,
  allTasks: Array<TaskNode>,
  targetProjectId: ProjectId | null,
  description: string,
  attachmentPaths?: ReadonlyMap<string, string>,
) =>
  /** The domain package formatter builds task nesting and details. */
  renderAdvancedMarkdownDocument(
    title,
    allTasks.filter((task) => task.projectId === targetProjectId && task.sectionId === null),
    sections
      .filter((section) => section.projectId === targetProjectId)
      .map((section) => ({
        title: section.title,
        tasks: allTasks.filter((task) => task.projectId === targetProjectId && task.sectionId === section.id),
      })),
    description,
    attachmentPaths,
  );

/**
 * Builds a Markdown document containing all user lists and projects.
 *
 * @param {Array<Project>} projects
 * @param {Array<Section>} sections
 * @param {Array<TaskNode>} tasks
 */
export const allMarkdownDocument = (
  projects: Array<Project>,
  sections: Array<Section>,
  tasks: Array<TaskNode>,
) =>
  renderTaskMarkdownDocument(
    "All tasks",
    [],
    [
      {
        title: "Inbox",
        tasks: tasks.filter((task) => task.projectId === null && task.sectionId === null),
      },
      ...sections
        .filter((section) => section.projectId === null)
        .map((section) => ({
          title: `Inbox / ${section.title}`,
          tasks: tasks.filter((task) => task.projectId === null && task.sectionId === section.id),
        })),
      ...projects.flatMap((project) => [
        {
          title: project.title,
          tasks: tasks.filter((task) => task.projectId === project.id && task.sectionId === null),
        },
        ...sections
          .filter((section) => section.projectId === project.id)
          .map((section) => ({
            title: `${project.title} / ${section.title}`,
            tasks: tasks.filter((task) => task.projectId === project.id && task.sectionId === section.id),
          })),
      ]),
    ],
  );

/** Returns a project's full parent path for an unambiguous Markdown heading.
 * @param project Project whose path is needed.
 * @param projectsById All projects indexed by ID.
 * @returns Project titles from the root to the requested project.
 */
const projectMarkdownPath = (project: Project, projectsById: Map<ProjectId, Project>): string => {
  const path = [project.title];
  const visited = new Set<ProjectId>([project.id]);
  let parentId = project.parentId;

  while (parentId !== null && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = projectsById.get(parentId);
    if (parent === undefined) break;
    path.unshift(parent.title);
    parentId = parent.parentId;
  }

  return path.join(" / ");
};

/**
 * Builds extended Markdown for all scopes, including their descriptions and project hierarchy.
 *
 * @param {Array<Project>} projects
 * @param {Array<Section>} sections
 * @param {Array<TaskNode>} tasks
 * @param {string} inboxDescription
 */
export const allAdvancedMarkdownDocument = (
  projects: Array<Project>,
  sections: Array<Section>,
  tasks: Array<TaskNode>,
  inboxDescription: string,
  attachmentPaths?: ReadonlyMap<string, string>,
) => {
  const projectsById = new Map(projects.map((project) => [project.id, project]));

  return renderAdvancedMarkdownDocument(
    "All tasks",
    [],
    [
      {
        title: "Inbox",
        description: inboxDescription,
        tasks: tasks.filter((task) => task.projectId === null && task.sectionId === null),
      },
      ...sections
        .filter((section) => section.projectId === null)
        .map((section) => ({
          title: `Inbox / ${section.title}`,
          tasks: tasks.filter((task) => task.projectId === null && task.sectionId === section.id),
        })),
      ...projects.flatMap((project) => [
        {
          title: projectMarkdownPath(project, projectsById),
          description: project.description,
          tasks: tasks.filter((task) => task.projectId === project.id && task.sectionId === null),
        },
        ...sections
          .filter((section) => section.projectId === project.id)
          .map((section) => ({
            title: `${projectMarkdownPath(project, projectsById)} / ${section.title}`,
            tasks: tasks.filter((task) => task.projectId === project.id && task.sectionId === section.id),
          })),
      ]),
    ],
    "",
    attachmentPaths,
  );
};
