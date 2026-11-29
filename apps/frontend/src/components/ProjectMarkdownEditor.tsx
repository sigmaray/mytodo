import type { QueryClient } from "@tanstack/react-query";
import type { Project, ProjectId, Section, SectionId, TaskNode } from "@todoist-clone/domain";
import { parseProjectMarkdown, renderTaskMarkdownDocument } from "@todoist-clone/domain";
import type { ParsedProjectMarkdown, ProjectMarkdownTask } from "@todoist-clone/domain";
import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { toast } from "react-toastify";
import type { ApplicationApi } from "../api";
import { projectQueryKey, sectionQueryKey, taskQueryKey } from "../queryKeys";
import { renderCommentMarkdown } from "./CommentAttachment";

/** Inputs required to edit and replace a project's task structure from Markdown.
 * @property {Project} project Project being edited.
 * @property {Array<Section>} sections Loaded project sections.
 * @property {Array<TaskNode>} tasks Loaded root task tree.
 * @property {ApplicationApi} api API used to remove and recreate project content.
 * @property {QueryClient} queryClient Cache invalidated after the replacement.
 */
type ProjectMarkdownEditorProps = {
  project: Project;
  sections: Array<Section>;
  tasks: Array<TaskNode>;
  api: ApplicationApi;
  queryClient: QueryClient;
};

/** Renders parsed Markdown tasks using the same rows and nesting as a project board.
 * @param {Array<ProjectMarkdownTask>} tasks Tasks at the current nesting level.
 * @param {number} depth Current task nesting depth.
 * @returns {ReactElement} Project-style task rows and nested task lists.
 */
const renderProjectMarkdownTasks = (tasks: Array<ProjectMarkdownTask>, depth = 0): ReactElement => (
  <ul className={depth === 0 ? "task-list" : "task-children"}>
    {tasks.map((task, index) => (
      <li key={`${task.title}-${index}`} className="task-item">
        <div
          className="task-row project-markdown-preview-task-row"
          style={{ paddingLeft: `${depth * 1.25}rem` }}
        >
          <input type="checkbox" checked={task.completed} disabled aria-label={`Complete ${task.title}`} />
          <span className={`task-title${task.completed ? " completed" : ""}`}>{task.title}</span>
        </div>
        {task.children.length > 0 ? renderProjectMarkdownTasks(task.children, depth + 1) : null}
      </li>
    ))}
  </ul>
);

/** Renders the parsed project body with project-board task rows and section headers.
 * @param {ParsedProjectMarkdown} project Parsed Markdown content.
 * @returns {ReactElement} Preview laid out like the project after saving.
 */
const renderProjectMarkdownPreview = (project: ParsedProjectMarkdown): ReactElement => (
  <div className="project-markdown-preview-board">
    <h3>{project.title}</h3>
    <section className="drop-zone project-markdown-preview-scope" aria-label="Project tasks">
      {project.tasks.length > 0 ? (
        renderProjectMarkdownTasks(project.tasks)
      ) : (
        <p className="empty">No project tasks yet.</p>
      )}
    </section>
    {project.sections.map((section) => (
      <section
        key={section.title}
        className="drop-zone project-markdown-preview-section"
        aria-label={`Section ${section.title}`}
      >
        <div className="section-header">
          <h2>{section.title}</h2>
        </div>
        {section.tasks.length > 0 ? (
          renderProjectMarkdownTasks(section.tasks)
        ) : (
          <p className="empty">Drop project tasks here.</p>
        )}
      </section>
    ))}
  </div>
);

/** Creates a task tree from the validated Markdown representation.
 * @param {Array<ProjectMarkdownTask>} tasks Tasks to create at this tree level.
 * @param {ApplicationApi} api API used to create and complete tasks.
 * @param {ProjectId} projectId Destination project.
 * @param {SectionId | null} sectionId Destination section, if any.
 * @param {string | null} parentId Parent task for nested tasks.
 * @returns A promise that resolves after all tasks and descendants are created.
 */
const createMarkdownTasks = async (
  tasks: Array<ProjectMarkdownTask>,
  api: ApplicationApi,
  projectId: ProjectId,
  sectionId: SectionId | null,
  parentId: string | null,
): Promise<void> => {
  for (const task of tasks) {
    const createdTask = await api.createTask(task.title, projectId, sectionId, parentId);
    if (task.completed) await api.patchTask(createdTask.id, true);
    await createMarkdownTasks(task.children, api, projectId, sectionId, createdTask.id);
  }
};

/** Renders the destructive Markdown editor, live preview, and validation workflow for one project.
 * @param {ProjectMarkdownEditorProps} props Project data and operations used by the editor.
 * @returns {ReactElement} The project editor trigger and optional dialogs.
 */
export const ProjectMarkdownEditor = ({
  project,
  sections,
  tasks,
  api,
  queryClient,
}: ProjectMarkdownEditorProps): ReactElement => {
  const projectSections = sections.filter((section) => section.projectId === project.id);
  const projectTasks = tasks.filter((task) => task.projectId === project.id);
  const initialMarkdown = renderTaskMarkdownDocument(
    project.title,
    projectTasks.filter((task) => task.sectionId === null),
    projectSections.map((section) => ({
      title: section.title,
      tasks: projectTasks.filter((task) => task.sectionId === section.id),
    })),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [validationError, setValidationError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const previewTriggerRef = useRef<HTMLButtonElement>(null);
  const previewDialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (isPreviewOpen) previewDialogRef.current?.focus();
  }, [isPreviewOpen]);

  /** Resets the draft to the latest rendered project content before opening the editor. */
  const openEditor = () => {
    setMarkdown(initialMarkdown);
    setValidationError("");
    setIsOpen(true);
  };

  /** Closes the preview and returns keyboard focus to its trigger. */
  const closePreview = () => {
    setIsPreviewOpen(false);
    previewTriggerRef.current?.focus();
  };

  /** Validates the current draft before opening its project-style preview. */
  const verifyAndPreview = () => {
    const parsed = parseProjectMarkdown(markdown);
    if (!parsed.valid) {
      setValidationError(parsed.error);
      return;
    }
    setValidationError("");
    toast.success("Markdown verified successfully.");
    setIsPreviewOpen(true);
  };

  /** Validates the draft, replaces project tasks and sections, and refreshes their cached data. */
  const verifyAndSave = async () => {
    const parsed = parseProjectMarkdown(markdown);
    if (!parsed.valid) {
      setValidationError(parsed.error);
      return;
    }

    setIsSaving(true);
    setValidationError("");
    try {
      for (const task of projectTasks.filter((item) => item.parentId === null)) {
        await api.deleteTask(task.id);
      }
      for (const section of projectSections) await api.deleteSection(section.id);

      for (const section of parsed.value.sections) {
        const created = await api.createSection(section.title, project.id);
        await createMarkdownTasks(section.tasks, api, project.id, created.id, null);
      }
      await createMarkdownTasks(parsed.value.tasks, api, project.id, null, null);
      if (parsed.value.title !== project.title)
        await api.updateProject(project.id, { title: parsed.value.title });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskQueryKey }),
        queryClient.invalidateQueries({ queryKey: sectionQueryKey }),
        queryClient.invalidateQueries({ queryKey: projectQueryKey }),
      ]);
      setIsOpen(false);
      toast.success("Project saved successfully.");
    } catch (error) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: taskQueryKey }),
        queryClient.invalidateQueries({ queryKey: sectionQueryKey }),
        queryClient.invalidateQueries({ queryKey: projectQueryKey }),
      ]);
      setValidationError(
        error instanceof Error
          ? `Save stopped after an API error: ${error.message}. Refresh the project to see which changes completed.`
          : "Save stopped after an API error. Refresh the project to see which changes completed.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const parsedPreview = parseProjectMarkdown(markdown);

  return (
    <>
      <button
        type="button"
        className="project-markdown-edit-trigger"
        onClick={openEditor}
        aria-label="Edit project as Markdown"
        title="Edit project as Markdown"
      >
        Edit as Markdown
      </button>
      {isOpen ? (
        <div
          className="project-markdown-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving && !isPreviewOpen) setIsOpen(false);
          }}
        >
          <section
            className="project-markdown-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Edit project as Markdown"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !isPreviewOpen && !isSaving) setIsOpen(false);
            }}
          >
            <header>
              <h2>Edit project as Markdown</h2>
              <button
                type="button"
                aria-label="Close Markdown editor"
                disabled={isSaving}
                onClick={() => setIsOpen(false)}
              >
                ×
              </button>
            </header>
            <p className="project-markdown-warning" role="note">
              Saving permanently deletes the existing project tasks and sections, including task descriptions,
              due dates, labels, comments, and attachment files. Tasks and sections will be recreated from
              this Markdown with new IDs. This editor cannot create or edit descriptions, due dates, labels,
              comments, or attachments.
            </p>
            <p className="project-markdown-format-hint">
              Format: # project title, ## section, - [ ] task. Indent subtasks with two spaces.
            </p>
            <textarea
              aria-label="Project Markdown"
              autoFocus
              spellCheck={false}
              value={markdown}
              onChange={(event) => {
                setMarkdown(event.target.value);
                setValidationError("");
              }}
            />
            {validationError ? (
              <p className="project-markdown-error" role="alert">
                {validationError}
              </p>
            ) : null}
            <footer>
              <button ref={previewTriggerRef} type="button" onClick={verifyAndPreview}>
                Verify and Preview
              </button>
              <span />
              <button type="button" disabled={isSaving} onClick={() => setIsOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={isSaving}
                onClick={() => void verifyAndSave()}
              >
                {isSaving ? "Saving…" : "Verify and Save"}
              </button>
            </footer>
          </section>
          {isPreviewOpen ? (
            <div
              className="project-markdown-preview-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closePreview();
              }}
            >
              <section
                ref={previewDialogRef}
                className="project-markdown-preview-dialog"
                role="dialog"
                aria-modal="true"
                aria-label="Markdown preview"
                tabIndex={-1}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    closePreview();
                  }
                }}
              >
                <header>
                  <h2>Markdown preview</h2>
                  <button type="button" aria-label="Close Markdown preview" onClick={closePreview}>
                    ×
                  </button>
                </header>
                <div className="comment-markdown project-markdown-preview-content">
                  {parsedPreview.valid
                    ? renderProjectMarkdownPreview(parsedPreview.value)
                    : renderCommentMarkdown(markdown)}
                </div>
              </section>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
};
