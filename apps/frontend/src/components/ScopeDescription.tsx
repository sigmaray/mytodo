import { Edit3, Plus, Trash2 } from "lucide-react";
import type { QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ApplicationApi } from "../api";
import { inboxDescriptionQueryKey } from "../queryKeys";
import { AutoGrowTextarea } from "./TaskFormFields";
import { renderCommentMarkdown } from "./CommentAttachment";

/** Properties required to edit and render the current Inbox or project description.
 * @property {ApplicationApi} api - API used to save the Inbox description.
 * @property {string | null} projectId - Selected project, or `null` for Inbox.
 * @property {string} description - Current description text.
 * @property {QueryClient} queryClient - Query cache used to refresh the Inbox description.
 * @property {(id: string, description: string) => void} onUpdateProject - Updates a project description.
 * @property {(message: string) => boolean} confirmDeletion - Confirms destructive changes.
 */
type ScopeDescriptionProps = {
  api: ApplicationApi;
  projectId: string | null;
  description: string;
  queryClient: QueryClient;
  onUpdateProject: (id: string, description: string) => void;
  confirmDeletion: (message: string) => boolean;
};

/** Renders and edits the description for the selected Inbox or project.
 * @param props Current description and persistence operations.
 * @returns The description editor or display block.
 */
export const ScopeDescription = ({
  api,
  projectId,
  description,
  queryClient,
  onUpdateProject,
  confirmDeletion,
}: ScopeDescriptionProps) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(description);
  const startEditing = () => {
    setDraft(description);
    setEditing(true);
  };
  const save = async () => {
    const value = draft.trim();
    if (projectId === null) {
      await api.updateInboxDescription(value);
      await queryClient.invalidateQueries({ queryKey: inboxDescriptionQueryKey });
    } else {
      onUpdateProject(projectId, value);
    }
    setEditing(false);
  };
  const remove = async () => {
    if (!confirmDeletion("Delete this description?")) return;
    if (projectId === null) {
      await api.updateInboxDescription("");
      await queryClient.invalidateQueries({ queryKey: inboxDescriptionQueryKey });
    } else {
      onUpdateProject(projectId, "");
    }
  };

  if (editing) {
    return (
      <section className="scope-description-editor" aria-label="Description editor">
        <h2>Description</h2>
        <AutoGrowTextarea
          ariaLabel="Scope description"
          autoFocus
          value={draft}
          onChange={setDraft}
          onKeyDown={(event) => {
            if (projectId !== null && event.key === "Enter" && event.ctrlKey) {
              event.preventDefault();
              void save();
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              setEditing(false);
            }
          }}
        />
        {projectId !== null ? <small>Press Ctrl+Enter to save.</small> : null}
        <div>
          <button type="button" className="btn-primary" onClick={() => void save()}>
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  if (!description) {
    return (
      <button type="button" className="add-description-trigger" onClick={startEditing}>
        <Plus size={15} aria-hidden="true" />
        Add description
      </button>
    );
  }

  return (
    <section className="scope-description" aria-labelledby="scope-description-title">
      <div>
        <h2 id="scope-description-title">Description</h2>
        <div>
          <button type="button" aria-label="Edit description" onClick={startEditing}>
            <Edit3 size={14} aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            aria-label="Delete description"
            className="danger"
            onClick={() => void remove()}
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>
      {projectId === null ? (
        <p>{description}</p>
      ) : (
        <div className="comment-markdown">{renderCommentMarkdown(description)}</div>
      )}
    </section>
  );
};
