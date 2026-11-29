import { useQueryClient } from "@tanstack/react-query";
import type { Project, ProjectId } from "@todoist-clone/domain";
import type { DragEvent, FormEvent, PointerEvent as ReactPointerEvent } from "react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ApplicationApi } from "../api";
import { isProjectWithinTree } from "../projectTree";
import { appendById, removeById, replaceById } from "../queryData";
import { projectQueryKey, sectionQueryKey, taskQueryKey } from "../queryKeys";

/**
 * API and current state required for project tree operations.
 *
 * @typedef {Object} SidebarProjectManagementOptions
 * @property {ApplicationApi | null} api - API operations for server data.
 * @property {Array<Project>} activeProjects - User's active projects.
 * @property {ProjectId | null} selectedProjectId - ID of the selected project.
 * @property {boolean} [confirmDelete] - Whether to ask for confirmation before deleting.
 * @property [onInboxSelect] - Navigates to the Inbox.
 * @property [onProjectSelect] - Opens a project.
 * @property closeSidebar - Closes the sidebar.
 */
type SidebarProjectManagementOptions = {
  api: ApplicationApi | null;

  activeProjects: Array<Project>;

  selectedProjectId: ProjectId | null;

  confirmDelete?: boolean;

  onInboxSelect?: () => void;

  onProjectSelect?: (projectId: ProjectId) => void;

  closeSidebar: () => void;
};

/**
 * Provides project creation, editing, deletion, and reordering for the sidebar.
 *
 * @param {SidebarProjectManagementOptions} parameter1
 * @returns Project management handlers and state.
 */
export const useSidebarProjectManagement = ({
  api,
  activeProjects,
  selectedProjectId,
  confirmDelete,
  onInboxSelect,
  onProjectSelect,
  closeSidebar,
}: SidebarProjectManagementOptions) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [draggingProjectId, setDraggingProjectId] = useState<ProjectId | null>(null);
  const [activeProjectDrop, setActiveProjectDrop] = useState<{
    id: ProjectId;
    position: "before" | "after" | "inside";
  } | null>(null);
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectParentId, setNewProjectParentId] = useState<ProjectId | null>(null);
  const [projectTitle, setProjectTitle] = useState("");
  const [editProjectId, setEditProjectId] = useState<ProjectId | null>(null);
  const [editProjectTitle, setEditProjectTitle] = useState("");
  const [openProjectMenuId, setOpenProjectMenuId] = useState<ProjectId | null>(null);
  const [openProjectMenuDirection, setOpenProjectMenuDirection] = useState<"up" | "down">("down");
  const draggedProjectRef = useRef<ProjectId | null>(null);
  const projectPointerStartRef = useRef<{ id: ProjectId; x: number; y: number } | null>(null);
  const projectPointerDragRef = useRef(false);
  const suppressProjectClickRef = useRef(false);
  const mobileProjectDropRef = useRef<{
    id: ProjectId;
    position: "before" | "after" | "inside";
  } | null>(null);
  const projectCreateInputRef = useRef<HTMLInputElement>(null);
  /** Applies project selection side effects without choosing how navigation occurs.
   * @param projectId Project to select.
   * @returns No value.
   */
  const selectProject = (projectId: ProjectId) => {
    closeSidebar();
    onProjectSelect?.(projectId);
  };
  const goToProject = (projectId: ProjectId) => {
    selectProject(projectId);
    navigate(`/?project=${encodeURIComponent(projectId)}`);
  };
  const commitProjectDrop = async (
    sourceId: ProjectId,
    target: Project,
    position: "before" | "after" | "inside",
  ) => {
    /** Reject drops onto a project or its descendant, and exit when the sidebar has no API. */
    const parentId = position === "inside" ? target.id : target.parentId;
    if (sourceId === target.id || isProjectWithinTree(activeProjects, parentId, sourceId) || api === null)
      return;
    try {
      if (position === "inside") await api.moveProject(sourceId, target.id);
      else {
        /** Moving to another level changes the parent and reorders the project among its siblings. */
        const siblings = activeProjects.filter(
          (item) => item.parentId === target.parentId && item.id !== sourceId,
        );
        const index = siblings.findIndex((item) => item.id === target.id);
        const beforeId = position === "before" ? target.id : (siblings[index + 1]?.id ?? null);
        const afterId = position === "before" ? (siblings[index - 1]?.id ?? null) : target.id;
        await api.moveProject(sourceId, target.parentId);
        await api.reorderProject(sourceId, beforeId, afterId);
      }
      await queryClient.invalidateQueries({ queryKey: projectQueryKey });
    } catch {
      /** Refetch to sync the UI with the server after a partial failure. */
      await queryClient.invalidateQueries({ queryKey: projectQueryKey });
    }
  };
  const positionFor = (row: HTMLElement, clientY: number) => {
    const rect = row.getBoundingClientRect();
    const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    return ratio < 0.2 ? ("before" as const) : ratio > 0.8 ? ("after" as const) : ("inside" as const);
  };
  const beginProjectDrag = (project: Project) => (event: ReactPointerEvent<HTMLAnchorElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    projectPointerStartRef.current = { id: project.id, x: event.clientX, y: event.clientY };
    projectPointerDragRef.current = false;
    mobileProjectDropRef.current = null;
  };
  const moveProjectDrag = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    const start = projectPointerStartRef.current;
    if (start === null) return;
    if (!projectPointerDragRef.current && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8)
      return;
    event.preventDefault();
    if (!projectPointerDragRef.current) {
      projectPointerDragRef.current = true;
      draggedProjectRef.current = start.id;
      setDraggingProjectId(start.id);
      setActiveProjectDrop(null);
    }
    const sourceId = start.id;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const row =
      element instanceof Element ? element.closest<HTMLElement>(".project-nav-row[data-project-id]") : null;
    const target = activeProjects.find((project) => project.id === row?.dataset.projectId);
    if (row === null || target === undefined) {
      /** A pointer outside the project clears the previous drop highlight. */
      mobileProjectDropRef.current = null;
      setActiveProjectDrop(null);
      return;
    }
    const position = positionFor(row, event.clientY);
    const parentId = position === "inside" ? target.id : target.parentId;
    const drop =
      /** Prevent cycles when nesting or moving a project between levels. */
      target.id === sourceId || isProjectWithinTree(activeProjects, parentId, sourceId)
        ? null
        : { id: target.id, position };
    mobileProjectDropRef.current = drop;
    setActiveProjectDrop(drop);
  };
  const finishProjectDrag = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    const sourceId = projectPointerDragRef.current ? draggedProjectRef.current : null;
    projectPointerStartRef.current = null;
    projectPointerDragRef.current = false;
    if (sourceId === null) return;
    suppressProjectClickRef.current = true;
    window.setTimeout(() => {
      suppressProjectClickRef.current = false;
    }, 0);
    const rememberedDrop = mobileProjectDropRef.current;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const row =
      element instanceof Element ? element.closest<HTMLElement>(".project-nav-row[data-project-id]") : null;
    const target = activeProjects.find(
      (project) => project.id === (rememberedDrop?.id ?? row?.dataset.projectId),
    );
    const position = rememberedDrop?.position ?? (row === null ? null : positionFor(row, event.clientY));
    /** Clear drag references before the async request to prevent duplicate moves. */
    draggedProjectRef.current = null;
    mobileProjectDropRef.current = null;
    setDraggingProjectId(null);
    setActiveProjectDrop(null);
    if (sourceId !== null && target !== undefined && position !== null)
      void commitProjectDrop(sourceId, target, position);
  };
  const cancelProjectDrag = () => {
    projectPointerStartRef.current = null;
    projectPointerDragRef.current = false;
    draggedProjectRef.current = null;
    mobileProjectDropRef.current = null;
    setDraggingProjectId(null);
    setActiveProjectDrop(null);
  };
  /** Persists a project's expanded state and updates the sidebar immediately.
   * @param project Project whose child visibility should be toggled.
   * @returns A promise resolved after the server confirms or rejects the update.
   */
  const toggleProjectExpanded = async (project: Project): Promise<void> => {
    if (api === null) return;
    const isExpanded = !project.isExpanded;
    queryClient.setQueryData<Array<Project>>(projectQueryKey, (current) =>
      current?.map((item) => (item.id === project.id ? { ...item, isExpanded } : item)),
    );
    try {
      const updated = await api.updateProject(project.id, { isExpanded });
      queryClient.setQueryData<Array<Project>>(projectQueryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      await queryClient.invalidateQueries({ queryKey: projectQueryKey });
    }
  };
  const markProjectDrop = (target: Project) => (event: DragEvent<HTMLElement>) => {
    const sourceId = event.dataTransfer.getData("application/x-project-id") || draggedProjectRef.current;
    if (sourceId === null || sourceId === target.id) return;
    const position = positionFor(event.currentTarget, event.clientY);
    const parentId = position === "inside" ? target.id : target.parentId;
    if (isProjectWithinTree(activeProjects, parentId, sourceId)) {
      setActiveProjectDrop(null);
      return;
    }
    event.preventDefault();
    setActiveProjectDrop({ id: target.id, position });
  };
  const dropProject = (target: Project) => (event: DragEvent<HTMLElement>) => {
    const sourceId = event.dataTransfer.getData("application/x-project-id") || draggedProjectRef.current;
    if (sourceId === null) return;
    event.preventDefault();
    event.stopPropagation();
    const position = positionFor(event.currentTarget, event.clientY);
    setDraggingProjectId(null);
    setActiveProjectDrop(null);
    draggedProjectRef.current = null;
    void commitProjectDrop(sourceId, target, position);
  };
  const createProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = projectTitle.trim();
    if (api === null || title.length === 0) return;
    /** Cancel a pending list request that could otherwise overwrite the newly added project. */
    await queryClient.cancelQueries({ queryKey: projectQueryKey });
    const created = await api.createProject(title, newProjectParentId);
    queryClient.setQueryData(projectQueryKey, (current: Array<Project> | undefined) =>
      appendById(current, created),
    );
    setProjectTitle("");
    setAddingProject(false);
    setNewProjectParentId(null);
    goToProject(created.id);
  };
  const editProject = async (project: Project, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = editProjectTitle.trim();
    if (api === null || title.length === 0) return;
    const updated = await api.updateProject(project.id, { title });
    queryClient.setQueryData(projectQueryKey, (current: Array<Project> | undefined) =>
      replaceById(current, updated),
    );
    setEditProjectId(null);
    setEditProjectTitle("");
  };
  const duplicateProject = async (project: Project) => {
    if (api === null) return;
    const duplicate = await api.duplicateProject(project.id);
    /** A duplicate creates related records, so update the project, section, and task caches. */
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: projectQueryKey }),
      queryClient.invalidateQueries({ queryKey: sectionQueryKey }),
      queryClient.invalidateQueries({ queryKey: taskQueryKey }),
    ]);
    goToProject(duplicate.id);
  };
  const archiveProject = async (project: Project) => {
    if (api === null) return;
    const archived = await api.archiveProject(project.id, true);
    queryClient.setQueryData(projectQueryKey, (current: Array<Project> | undefined) =>
      replaceById(current, archived),
    );
    /** An archived project must not remain the active route in the current sidebar. */
    if (selectedProjectId === project.id) onInboxSelect?.();
  };
  const deleteProject = async (project: Project) => {
    if (api === null) return;
    if (confirmDelete !== false && !window.confirm(`Delete project “${project.title}” and all its tasks?`))
      return;
    /** Update dependent UI collections after the server cascades the deletion. */
    await api.deleteProject(project.id);
    queryClient.setQueryData(projectQueryKey, (current: Array<Project> | undefined) =>
      removeById(current, project.id),
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: sectionQueryKey }),
      queryClient.invalidateQueries({ queryKey: taskQueryKey }),
    ]);
    if (selectedProjectId === project.id) onInboxSelect?.();
  };
  return {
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
    mobileProjectDropRef,
    suppressProjectClickRef,
    projectCreateInputRef,
    selectProject,
    goToProject,
    commitProjectDrop,
    positionFor,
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
  };
};
