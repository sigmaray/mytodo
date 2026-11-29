import type { Project, ProjectId } from "@todoist-clone/domain";
import clsx from "clsx";
import { Archive, Copy, Edit3, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { DragEvent } from "react";
import type { ApplicationApi } from "../api";
import { projectDepth } from "../projectTree";
import { AutoFocusTextInput } from "./TaskFormFields";
import type { useSidebarProjectManagement } from "./useSidebarProjectManagement";

/**
 * State and handlers provided by the project management hook.
 *
 * @typedef {ReturnType<typeof useSidebarProjectManagement>} ProjectManagement
 */
type ProjectManagement = ReturnType<typeof useSidebarProjectManagement>;

/**
 * Data, navigation handlers, and menus for the project list.
 *
 * @typedef {Object} SidebarProjectsProps
 * @property {ApplicationApi | null} api - API operations for server data.
 * @property {Array<Project>} navigationProjects - Projects displayed in the sidebar.
 * @property {Array<Project>} activeProjects - User's active projects.
 * @property {ProjectId | null} selectedProjectId - ID of the selected project.
 * @property {string} activePage - Current application page.
 * @property {boolean} projectArchivingEnabled - Whether project archiving is enabled.
 * @property [isProjectDropActive] - Whether a project is an active drag target.
 * @property [onProjectDragEnter] - Handles entering a project during a drag.
 * @property [onProjectDragOver] - Updates the project drop target during a drag.
 * @property [onProjectDragLeave] - Clears the project hover state.
 * @property [onProjectDrop] - Handles dropping onto a project.
 * @property {ProjectManagement} management - Project management handlers.
 */
type SidebarProjectsProps = {
  api: ApplicationApi | null;

  navigationProjects: Array<Project>;

  activeProjects: Array<Project>;

  selectedProjectId: ProjectId | null;

  activePage: string;

  projectArchivingEnabled: boolean;

  isProjectDropActive?: (projectId: ProjectId | null) => boolean;

  onProjectDragEnter?: (projectId: ProjectId) => DragEventHandler<HTMLElement>;

  onProjectDragOver?: (projectId: ProjectId) => DragEventHandler<HTMLElement>;

  onProjectDragLeave?: (projectId: ProjectId) => DragEventHandler<HTMLElement>;

  onProjectDrop?: (projectId: ProjectId) => DragEventHandler<HTMLElement>;

  management: ProjectManagement;
};

/**
 * HTML drag event handler type for the specified element.
 *
 * @typedef {(event: DragEvent<T>) => void} DragEventHandler
 * @template T
 */
type DragEventHandler<T extends HTMLElement> = (event: DragEvent<T>) => void;

/**
 * Renders the project tree with action menus, editing, and drag and drop.
 *
 * @param {SidebarProjectsProps} parameter1
 * @returns The project tree.
 */
export const SidebarProjects = ({
  api,
  navigationProjects,
  activeProjects,
  selectedProjectId,
  activePage,
  projectArchivingEnabled,
  isProjectDropActive,
  onProjectDragEnter,
  onProjectDragOver,
  onProjectDragLeave,
  onProjectDrop,
  management,
}: SidebarProjectsProps) => {
  const {
    draggingProjectId,
    activeProjectDrop,
    addingProject,
    newProjectParentId,
    projectTitle,
    editProjectId,
    editProjectTitle,
    openProjectMenuId,
    openProjectMenuDirection,
    setDraggingProjectId,
    setActiveProjectDrop,
    setAddingProject,
    setNewProjectParentId,
    setProjectTitle,
    setEditProjectId,
    setEditProjectTitle,
    setOpenProjectMenuId,
    setOpenProjectMenuDirection,
    draggedProjectRef,
    suppressProjectClickRef,
    projectCreateInputRef,
    beginProjectDrag,
    moveProjectDrag,
    finishProjectDrag,
    cancelProjectDrag,
    markProjectDrop,
    dropProject,
    createProject,
    editProject,
    duplicateProject,
    archiveProject,
    deleteProject,
    toggleProjectExpanded,
    selectProject,
  } = management;
  return (
    <>
      <div className="sidebar-group">
        <h2>My Projects</h2>
        {navigationProjects.map((project) =>
          editProjectId === project.id ? (
            <form
              key={project.id}
              className="project-edit-form"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setEditProjectId(null);
                  setEditProjectTitle("");
                }
              }}
              onSubmit={(event) => void editProject(project, event)}
            >
              <label htmlFor={`project-edit-${project.id}`}>Project title</label>
              <AutoFocusTextInput
                id={`project-edit-${project.id}`}
                autoFocus
                value={editProjectTitle}
                onChange={(event) => setEditProjectTitle(event.target.value)}
              />
              <button type="submit">Save project</button>
              <button
                type="button"
                onClick={() => {
                  setEditProjectId(null);
                  setEditProjectTitle("");
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <div
              key={project.id}
              data-project-id={project.id}
              data-project-parent-id={project.parentId ?? ""}
              data-project-expanded={String(project.isExpanded)}
              data-project-has-children={String(
                activeProjects.some((candidate) => candidate.parentId === project.id),
              )}
              data-mobile-drop-project={project.id}
              style={{ paddingInlineStart: `${Math.min(projectDepth(activeProjects, project), 8) * 18}px` }}
              className={clsx(
                "project-nav-row",
                draggingProjectId === project.id && "project-dragging",
                activeProjectDrop?.id === project.id && `project-drop-${activeProjectDrop.position}`,
              )}
              draggable={false}
              onDragStart={(event) => {
                /** Store the project ID in the HTML drag payload so drops also work outside the sidebar. */
                draggedProjectRef.current = project.id;
                setDraggingProjectId(project.id);
                setActiveProjectDrop(null);
                event.dataTransfer.setData("application/x-project-id", project.id);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={cancelProjectDrag}
              onDragOver={markProjectDrop(project)}
              onDragLeave={(event) => {
                /** Moving between child elements does not count as leaving the drop target. */
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setActiveProjectDrop(null);
              }}
              onDrop={dropProject(project)}
            >
              {activeProjects.some((candidate) => candidate.parentId === project.id) ? (
                <button
                  type="button"
                  className="project-collapse-toggle"
                  aria-label={`${project.isExpanded ? "Collapse" : "Expand"} project ${project.title}`}
                  aria-expanded={project.isExpanded}
                  onClick={() => void toggleProjectExpanded(project)}
                >
                  {project.isExpanded ? (
                    <i className="fa-solid fa-square-minus project-state-icon" aria-hidden="true" />
                  ) : (
                    <i className="fa-solid fa-square-plus project-state-icon" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span
                  className="project-collapse-leaf"
                  aria-label={`Project ${project.title} has no subprojects`}
                >
                  <i className="fa-solid fa-file project-state-icon" aria-hidden="true" />
                </span>
              )}
              <Link
                to={`/?project=${encodeURIComponent(project.id)}`}
                draggable={false}
                className={clsx(
                  "nav-button",
                  activePage === "tasks" && selectedProjectId === project.id && "active",
                  isProjectDropActive?.(project.id) && "drop-active",
                )}
                title={project.title}
                onPointerDown={beginProjectDrag(project)}
                onPointerMove={moveProjectDrag}
                onPointerUp={finishProjectDrag}
                onPointerCancel={cancelProjectDrag}
                onClick={(event) => {
                  if (suppressProjectClickRef.current) {
                    event.preventDefault();
                    suppressProjectClickRef.current = false;
                    return;
                  }
                  if (
                    event.button === 0 &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey
                  )
                    selectProject(project.id);
                }}
                onDragEnter={onProjectDragEnter?.(project.id)}
                onDragOver={onProjectDragOver?.(project.id)}
                onDragLeave={onProjectDragLeave?.(project.id)}
                onDrop={onProjectDrop?.(project.id)}
              >
                {project.title}
              </Link>
              <details
                className={clsx(
                  "project-menu",
                  openProjectMenuId === project.id && openProjectMenuDirection === "up" && "opens-up",
                )}
                open={openProjectMenuId === project.id}
              >
                <summary
                  aria-label={`Project menu ${project.title}`}
                  onClick={(event) => {
                    event.preventDefault();
                    if (openProjectMenuId !== project.id) {
                      const trigger = event.currentTarget.getBoundingClientRect();
                      const spaceBelow = window.innerHeight - trigger.bottom;
                      const spaceAbove = trigger.top;
                      const estimatedMenuHeight = projectArchivingEnabled ? 220 : 184;
                      setOpenProjectMenuDirection(
                        spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow ? "up" : "down",
                      );
                    }
                    setOpenProjectMenuId((current) => (current === project.id ? null : project.id));
                  }}
                >
                  <MoreHorizontal size={17} aria-hidden="true" />
                </summary>
                <div className="project-menu-items">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      setNewProjectParentId(project.id);
                      setProjectTitle("");
                      setAddingProject(true);
                    }}
                  >
                    ＋ Add subproject
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      setEditProjectId(project.id);
                      setEditProjectTitle(project.title);
                    }}
                  >
                    <Edit3 size={14} aria-hidden="true" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      void duplicateProject(project);
                    }}
                  >
                    <Copy size={14} aria-hidden="true" /> Duplicate
                  </button>
                  {projectArchivingEnabled ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenProjectMenuId(null);
                        void archiveProject(project);
                      }}
                    >
                      <Archive size={14} aria-hidden="true" /> Archive
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      setOpenProjectMenuId(null);
                      void deleteProject(project);
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Delete
                  </button>
                </div>
              </details>
            </div>
          ),
        )}
      </div>
      {api !== null ? (
        <div className="sidebar-create-block">
          {addingProject ? (
            <form
              className="inline-create-form"
              onSubmit={(event) => void createProject(event)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setAddingProject(false);
                  setProjectTitle("");
                  setNewProjectParentId(null);
                }
              }}
            >
              {newProjectParentId !== null ? (
                <p>
                  Subproject of {activeProjects.find((project) => project.id === newProjectParentId)?.title}
                </p>
              ) : null}
              <label htmlFor="project-title">Title</label>
              <input
                ref={projectCreateInputRef}
                id="project-title"
                aria-label="Project title"
                value={projectTitle}
                onChange={(event) => setProjectTitle(event.target.value)}
              />
              <div>
                <button type="submit" className="btn-primary">
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingProject(false);
                    setProjectTitle("");
                    setNewProjectParentId(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="add-project-trigger"
              onClick={() => {
                setNewProjectParentId(null);
                setProjectTitle("");
                setAddingProject(true);
              }}
            >
              <Plus size={16} aria-hidden="true" />
              Add project
            </button>
          )}
        </div>
      ) : null}
    </>
  );
};
