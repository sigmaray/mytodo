import type { DragEndEvent } from "@dnd-kit/core";
import type { QueryClient } from "@tanstack/react-query";
import type { Task, TaskNode } from "@todoist-clone/domain";
import { Edit3, MoveRight, Plus, Trash2 } from "lucide-react";
import type { FormEvent, MouseEvent as ReactMouseEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import type { ApplicationApi } from "./api";
import type { ZipExportKind } from "./pages/ExportPage";
import { AutoGrowTextarea, buildCalendarDays, calendarMonthLabel } from "./components/TaskFormFields";
import { renderCommentMarkdown } from "./components/CommentAttachment";
import { toLocalIsoDate } from "./dateUtils";
import { inboxDescriptionQueryKey, taskQueryKey } from "./queryKeys";
import {
  createPlacementOptions,
  currentMarkdown,
  filterTaskTree,
  inboxPlacement,
  parsePlacement,
  projectPlacement,
} from "./taskAppUtils";
import { createTaskAppExportModel } from "./taskAppExportModel";
import type { useTaskAppActions } from "./useTaskAppActions";
import type { TaskAppViewModelState } from "./useTaskAppState";

/**
 * Queries, state, and actions used to compute the workspace view model.
 *
 * @typedef {Object} TaskAppViewModelInput
 * @property {ApplicationApi} api - API operations for server data.
 * @property {QueryClient} queryClient - Cache client for server queries.
 * @property {TaskAppViewModelState} state - Current workspace data.
 * @property {ReturnType<typeof useTaskAppActions>} actions - Actions available to the interface.
 * @property {string} currentPath - Current navigation path.
 * @property {boolean} attachmentsEnabled - Whether attachments can be used.
 * @property {string | undefined} inboxDescription - Inbox description.
 */
type TaskAppViewModelInput = {
  api: ApplicationApi;

  queryClient: QueryClient;

  state: TaskAppViewModelState;

  actions: ReturnType<typeof useTaskAppActions>;

  currentPath: string;

  attachmentsEnabled: boolean;

  inboxDescription: string | undefined;
};

/**
 * Computes the data, titles, available actions, and lists to display.
 *
 * @param {TaskAppViewModelInput} parameter1
 * @returns The workspace view model.
 */
export const useTaskAppViewModel = ({
  api,
  queryClient,
  state,
  actions,
  currentPath,
  attachmentsEnabled,
  inboxDescription,
}: TaskAppViewModelInput) => {
  const [zipExportPending, setZipExportPending] = useState(false);
  const {
    dateListFilter,
    calendarMonth,
    setAddTaskOpen,
    setAddTaskTitle,
    setAddTaskDescription,
    setAddTaskFiles,
    setAddTaskDate,
    setAddTaskLabels,
    setAddTaskLabelInput,
    setShowAddTaskDescription,
    setShowAddTaskDate,
    setShowAddTaskLabels,
    setAddTaskPlacement,
    setAddTaskBeforeId,
    subtaskTitle,
    setSubtaskTitle,
    subtaskParentId,
    setSubtaskParentId,
    draggingTaskId,
    setDraggingTaskId,
    activeDragTarget,
    setActiveDragTarget,
    setActiveDropZone,
    targetProjectId,
    setEditingProjectTitle,
    projectTitleDraft,
    setProjectTitleDraft,
    targetSectionId,
    editTaskId,
    setEditTaskId,
    editTitle,
    setEditTitle,
    editPlacement,
    setEditPlacement,
    setTaskContextMenu,
    selectionMode,
    setSelectionMode,
    setSelectedMoveOpen,
    selectedMovePlacement,
    setSelectedMovePlacement,
    editingScopeDescription,
    setEditingScopeDescription,
    scopeDescriptionDraft,
    setScopeDescriptionDraft,
  } = state;
  const {
    confirmDeletion,
    updateProjectMutation,
    toggleMutation,
    requestTaskDelete,
    selectedMoveMutation,
    selectedDeleteMutation,
    startSubtask,
    submitSubtask,
    startMobileTaskDrag,
    moveMobileDrag,
    finishMobileDrag,
    cancelMobileDrag,
    startDragging,
    moveTaskOntoTask,
    markDragTarget,
    handleTaskKeys,
    startEditing,
    openDetails,
    submitEdit,
    allTasks,
    flatTasks,
    selectedRootTasks,
    selectedTaskIds,
    clearSelection,
    toggleTaskSelection,
    allProjects,
    activeProjects,
    allSections,
  } = actions;

  const inboxSections = allSections.filter((section) => section.projectId === null);
  const projectSections = allSections.filter(
    (section) => section.projectId === targetProjectId && targetProjectId !== null,
  );
  const inboxRootTasks = allTasks.filter((task) => task.projectId === null && task.sectionId === null);
  const projectRootTasks = allTasks.filter(
    (task) => task.projectId === targetProjectId && task.sectionId === null,
  );
  const currentScopeDescription =
    targetProjectId === null
      ? (inboxDescription ?? "")
      : (activeProjects.find((project) => project.id === targetProjectId)?.description ?? "");
  const startScopeDescriptionEdit = () => {
    setScopeDescriptionDraft(currentScopeDescription);
    setEditingScopeDescription(true);
  };
  const saveScopeDescription = async () => {
    /** The Inbox description is stored in user settings; project descriptions are stored on the project record. */
    const description = scopeDescriptionDraft.trim();
    if (targetProjectId === null) {
      await api.updateInboxDescription(description);
      await queryClient.invalidateQueries({ queryKey: inboxDescriptionQueryKey });
    } else {
      updateProjectMutation.mutate({ id: targetProjectId, description });
    }
    setEditingScopeDescription(false);
  };
  const removeScopeDescription = async () => {
    if (!confirmDeletion("Delete this description?")) return;
    if (targetProjectId === null) {
      await api.updateInboxDescription("");
      await queryClient.invalidateQueries({ queryKey: inboxDescriptionQueryKey });
    } else {
      updateProjectMutation.mutate({ id: targetProjectId, description: "" });
    }
  };
  const scopeDescriptionBlock = editingScopeDescription ? (
    <section className="scope-description-editor" aria-label="Description editor">
      <h2>Description</h2>
      <AutoGrowTextarea
        ariaLabel="Scope description"
        autoFocus
        value={scopeDescriptionDraft}
        onChange={setScopeDescriptionDraft}
        onKeyDown={(event) => {
          if (targetProjectId !== null && event.key === "Enter" && event.ctrlKey) {
            event.preventDefault();
            void saveScopeDescription();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setEditingScopeDescription(false);
          }
        }}
      />
      {targetProjectId !== null ? <small>Press Ctrl+Enter to save.</small> : null}
      <div>
        <button type="button" className="btn-primary" onClick={() => void saveScopeDescription()}>
          Save
        </button>
        <button type="button" onClick={() => setEditingScopeDescription(false)}>
          Cancel
        </button>
      </div>
    </section>
  ) : currentScopeDescription ? (
    <section className="scope-description" aria-labelledby="scope-description-title">
      <div>
        <h2 id="scope-description-title">Description</h2>
        <div>
          <button type="button" aria-label="Edit description" onClick={startScopeDescriptionEdit}>
            <Edit3 size={14} aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            aria-label="Delete description"
            className="danger"
            onClick={() => void removeScopeDescription()}
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>
      {targetProjectId === null ? (
        <p>{currentScopeDescription}</p>
      ) : (
        <div className="comment-markdown">{renderCommentMarkdown(currentScopeDescription)}</div>
      )}
    </section>
  ) : (
    <button type="button" className="add-description-trigger" onClick={startScopeDescriptionEdit}>
      <Plus size={15} aria-hidden="true" />
      Add description
    </button>
  );

  const taskActions = {
    toggleTask: toggleMutation.mutate,
    startEditing,
    openDetails,
    selectionMode,
    attachmentsEnabled,
    selectedTaskIds,
    toggleTaskSelection,
    openContextMenu: (task: TaskNode) => (event: ReactMouseEvent<HTMLElement>) => {
      /** Show the context menu only on task lists and keep it within the viewport. */
      if (pageMode !== "tasks") return;
      event.preventDefault();
      const width = 196;
      const height = 176;
      setTaskContextMenu({
        task,
        left: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
      });
    },
    startSubtask,
    startDragging,
    startMobileTaskDrag,
    moveMobileDrag,
    finishMobileDrag,
    cancelMobileDrag,
    deleteTask: requestTaskDelete,
    submitSubtask,
    submitEdit,
    cancelSubtask: () => {
      setSubtaskParentId(null);
      setSubtaskTitle("");
    },
    cancelEdit: () => {
      setEditTaskId(null);
      setEditTitle("");
      setEditPlacement(inboxPlacement);
    },
    editTaskId,
    editTitle,
    editPlacement,
    subtaskParentId,
    subtaskTitle,
    draggingTaskId,
    activeDragTarget,
    placementOptions: createPlacementOptions(activeProjects, allSections),
    moveTaskOntoTask,
    markDragTarget,
    clearDragTarget: () => setActiveDragTarget(null),
    finishDragging: () => {
      setDraggingTaskId(null);
      setActiveDragTarget(null);
    },
    handleTaskKeys,
    setEditTitle,
    setEditPlacement,
    setSubtaskTitle,
  };

  const taskTargetLabel =
    targetSectionId !== null
      ? (allSections.find((section) => section.id === targetSectionId)?.title ?? "selected section")
      : targetProjectId !== null
        ? (allProjects.find((project) => project.id === targetProjectId)?.title ?? "selected project")
        : "Inbox";
  const pageMode =
    currentPath === "/dates"
      ? "dates"
      : currentPath === "/labels"
        ? "labels"
        : currentPath === "/attachments"
          ? "attachments"
          : currentPath === "/export"
            ? "export"
            : "tasks";
  useEffect(() => {
    if (pageMode !== "tasks") clearSelection();
  }, [pageMode]);
  useEffect(() => {
    const handleSelectionKeys = (event: globalThis.KeyboardEvent) => {
      /** Escape clears the selection; repeated keys and input fields are ignored below. */
      if (event.key === "Escape") {
        if (selectionMode) {
          event.preventDefault();
          clearSelection();
        }
        return;
      }
      if (event.repeat) return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.code !== "KeyS" || typing || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (selectionMode) clearSelection();
      else setSelectionMode(true);
    };
    document.addEventListener("keydown", handleSelectionKeys);
    return () => document.removeEventListener("keydown", handleSelectionKeys);
  }, [selectionMode]);
  const selectedLabel = new URLSearchParams(window.location.search).get("label") ?? "";
  const todayDate = toLocalIsoDate(new Date());
  const viewTasks =
    pageMode === "dates"
      ? filterTaskTree(allTasks, (task) => {
          /** Exclude tasks without due dates before applying the selected date range. */
          if (!task.dueDate) return false;
          switch (dateListFilter) {
            case "all":
              return true;
            case "overdue":
              return task.dueDate < todayDate;
            case "today":
              return task.dueDate === todayDate;
            case "upcoming":
              return task.dueDate > todayDate;
          }
        })
      : filterTaskTree(
          allTasks,
          (task) => task.labels.length > 0 && (!selectedLabel || task.labels.includes(selectedLabel)),
        );
  const calendarTasks = flatTasks.filter((task) => task.dueDate !== null);
  const calendarDays = buildCalendarDays(calendarMonth);
  const calendarLabel = calendarMonthLabel(calendarMonth);
  const calendarTaskCount = calendarTasks.filter((task) => task.dueDate?.startsWith(calendarMonth)).length;
  const calendarTaskLocation = (task: Task) => {
    /** Prefer the section, then the project, and otherwise show the Inbox in the placement label. */
    const taskSection =
      task.sectionId === null ? null : (allSections.find((item) => item.id === task.sectionId) ?? null);
    const taskProject =
      task.projectId === null ? null : (allProjects.find((item) => item.id === task.projectId) ?? null);
    return taskSection?.title ?? taskProject?.title ?? "Inbox";
  };
  const viewTitle =
    pageMode === "dates"
      ? "Dates"
      : pageMode === "labels"
        ? selectedLabel
          ? `Label: ${selectedLabel}`
          : "Labels"
        : pageMode === "attachments"
          ? "Attachments"
          : pageMode === "export"
            ? "Export"
            : targetProjectId === null
              ? "Inbox"
              : taskTargetLabel;
  const selectedProject =
    targetProjectId === null ? null : (allProjects.find((item) => item.id === targetProjectId) ?? null);
  const saveProjectTitle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = projectTitleDraft.trim();
    if (selectedProject === null || title.length === 0) return;
    try {
      /** Close the inline editor only after the mutation succeeds. */
      await updateProjectMutation.mutateAsync({ id: selectedProject.id, title });
      setEditingProjectTitle(false);
      setProjectTitleDraft("");
    } catch {
      toast.error("Could not update project name");
    }
  };
  const taskAttachments = flatTasks.flatMap((task) =>
    task.comments.flatMap((comment) =>
      (comment.attachments ?? []).map((attachment) => ({
        ...attachment,
        taskId: task.id,
        taskTitle: task.title,
        projectId: task.projectId,
        uploadedAt: comment.createdAt,
      })),
    ),
  );
  const markdown = currentMarkdown(taskTargetLabel, inboxRootTasks, allSections, allTasks, targetProjectId);
  const openAddTaskDialog = (placement: string, beforeId: string | null = null) => {
    /** Start each new dialog with a clean draft instead of reusing previous input. */
    setAddTaskPlacement(placement);
    setAddTaskBeforeId(beforeId);
    setAddTaskTitle("");
    setAddTaskDescription("");
    setAddTaskFiles([]);
    setAddTaskDate("");
    setAddTaskLabels([]);
    setAddTaskLabelInput("");
    setShowAddTaskDescription(false);
    setShowAddTaskDate(false);
    setShowAddTaskLabels(false);
    setAddTaskOpen(true);
  };
  const deleteAllTasks = async () => {
    /** Delete only roots from the current project or Inbox; the server cascades to descendants. */
    const roots = flatTasks.filter((task) => task.parentId === null && task.projectId === targetProjectId);
    if (roots.length === 0) return;
    const scope =
      targetProjectId === null
        ? "Inbox"
        : (allProjects.find((project) => project.id === targetProjectId)?.title ?? "this project");
    if (!confirmDeletion(`Delete all ${roots.length} top-level tasks in ${scope}, including their subtasks?`))
      return;
    await Promise.all(roots.map((task) => api.deleteTask(task.id)));
    await queryClient.invalidateQueries({ queryKey: taskQueryKey });
  };
  const deleteSelectedTasks = () => {
    if (
      selectedRootTasks.length === 0 ||
      !confirmDeletion(
        `Delete ${selectedRootTasks.length} selected ${selectedRootTasks.length === 1 ? "task" : "tasks"} and all their subtasks?`,
      )
    )
      return;
    selectedDeleteMutation.mutate(selectedRootTasks.map((task) => task.id));
  };
  const moveSelectedTasks = () => {
    if (selectedRootTasks.length === 0) return;
    const placement = parsePlacement(selectedMovePlacement, allSections);
    selectedMoveMutation.mutate({ taskIds: selectedRootTasks.map((task) => task.id), ...placement });
  };
  const selectionToolbar = selectionMode ? (
    <div className="selection-toolbar" role="group" aria-label="Selected task actions">
      <span role="status">{selectedRootTasks.length} selected</span>
      <button
        type="button"
        className="danger"
        disabled={selectedRootTasks.length === 0 || selectedDeleteMutation.isPending}
        onClick={deleteSelectedTasks}
      >
        <Trash2 size={15} aria-hidden="true" />
        Delete selected tasks
      </button>
      <button
        type="button"
        disabled={selectedRootTasks.length === 0 || selectedMoveMutation.isPending}
        onClick={() => {
          setSelectedMovePlacement(
            targetProjectId === null ? inboxPlacement : projectPlacement(targetProjectId),
          );
          setSelectedMoveOpen(true);
        }}
      >
        <MoveRight size={15} aria-hidden="true" />
        Move selected tasks
      </button>
      <button type="button" onClick={clearSelection}>
        Cancel selection
      </button>
    </div>
  ) : null;

  const finishDndDrag = (_event: DragEndEvent) => {
    setDraggingTaskId(null);
    setActiveDragTarget(null);
    setActiveDropZone(null);
  };

  const exportModel = createTaskAppExportModel({
    allProjects,
    allSections,
    allTasks,
    flatTasks,
    targetProjectId,
    taskTargetLabel,
    inboxDescription,
  });
  /** Runs a ZIP download with feedback and prevents concurrent archive generation.
   * @param exportAction Archive generation and download operation.
   * @returns A promise resolved after the archive is downloaded or an error is reported.
   */
  const runZipExport = async (exportAction: () => Promise<void>): Promise<void> => {
    if (zipExportPending) return;
    setZipExportPending(true);
    try {
      await exportAction();
      toast.success("Export ZIP downloaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the export ZIP.");
    } finally {
      setZipExportPending(false);
    }
  };

  /** Exports the selected Inbox or project in a ZIP format with attachments.
   * @param kind Requested archive document format.
   * @returns A promise resolved after archive generation completes.
   */
  const exportScopeZip = (kind: ZipExportKind): Promise<void> =>
    runZipExport(
      kind === "advancedMarkdown" ? exportModel.exportAdvancedMarkdownZip : exportModel.exportJsonZip,
    );

  /** Exports the full workspace in a ZIP format with attachments.
   * @param kind Requested archive document format.
   * @returns A promise resolved after archive generation completes.
   */
  const exportAllZip = (kind: ZipExportKind): Promise<void> =>
    runZipExport(
      kind === "advancedMarkdown" ? exportModel.exportAllAdvancedMarkdownZip : exportModel.exportAllJsonZip,
    );
  return {
    inboxSections,
    projectSections,
    inboxRootTasks,
    projectRootTasks,
    scopeDescriptionBlock,
    taskActions,
    taskTargetLabel,
    pageMode,
    selectedLabel,
    viewTasks,
    calendarTasks,
    calendarDays,
    calendarLabel,
    calendarTaskCount,
    calendarTaskLocation,
    viewTitle,
    selectedProject,
    saveProjectTitle,
    taskAttachments,
    markdown,
    openAddTaskDialog,
    deleteAllTasks,
    moveSelectedTasks,
    selectionToolbar,
    finishDndDrag,
    zipExportPending,
    exportScopeZip,
    exportAllZip,
    ...exportModel,
  };
};
