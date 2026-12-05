import { z } from "zod";

/** Validates allowed task fields and the integrity of its comment list.
 * @property {string} [title] - New task title, trimmed and non-empty when supplied.
 * @property {string} [description] - Detailed description, limited to the API size constraint.
 * @property {string | null} [dueDate] - Due date in YYYY-MM-DD format, or `null` to clear it.
 * @property {Array<string>} [labels] - Complete label list, limited by count and length.
 * @property {Array<Object>} [comments] - Complete ordered comment list.
 * @property {string} [comments.id] - Existing comment ID; omit it for a new comment.
 * @property {string} comments.body - Comment text; it may be empty when a file is attached.
 * @property {Array<Object>} [comments.attachments] - References to files already uploaded for the comment.
 * @property {string} comments.attachments.id - File UUID in internal storage.
 * @property {string} comments.attachments.name - File name shown to users and used for downloads.
 * @property {string} comments.attachments.mimeType - File MIME type.
 * @property {number} comments.attachments.size - File size in bytes.
 * @property {boolean} [completed] - New completion status.
 * @property {string | null} [projectId] - Destination project, or `null` for the Inbox.
 * @property {string | null} [sectionId] - Destination section, or `null` for the project root.
 */
export const patchTaskSchema = z.object({
  title: z.string().trim().min(1).optional(),
  description: z.string().max(20000).optional(),
  dueDate: z.string().date().nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
  comments: z
    .array(
      z.object({
        id: z.string().optional(),
        body: z.string().max(5000),
        attachments: z
          .array(
            z.object({
              id: z.string(),
              name: z.string(),
              mimeType: z.string(),
              size: z.number(),
            }),
          )
          .optional(),
      }),
    )
    .refine(
      /** A comment without text is allowed only when it has at least one attachment. */
      (comments) =>
        comments.every((comment) => comment.body.trim().length > 0 || (comment.attachments?.length ?? 0) > 0),
      "Comment text or at least one attachment is required",
    )
    .refine(
      /** Duplicate IDs could make an update or deletion target ambiguous. */
      (comments) =>
        new Set(comments.flatMap((comment) => (comment.id === undefined ? [] : [comment.id]))).size ===
        comments.filter((comment) => comment.id !== undefined).length,
      "Comment IDs must be unique",
    )
    .optional(),
  completed: z.boolean().optional(),
  projectId: z.string().nullable().optional(),
  sectionId: z.string().nullable().optional(),
});

/** Validates a task's new placement and its neighboring tasks.
 * @property {string | null} parentId - New parent task, or the tree root.
 * @property {string | null} projectId - Destination project, or the Inbox.
 * @property {string | null} sectionId - Destination section, or the project root.
 * @property {string | null} beforeId - ID of the neighboring task to place this task before.
 * @property {string | null} afterId - ID of the neighboring task to place this task after.
 */
export const moveTaskSchema = z.object({
  parentId: z.string().nullable().default(null),
  projectId: z.string().nullable().default(null),
  sectionId: z.string().nullable().default(null),
  beforeId: z.string().nullable().default(null),
  afterId: z.string().nullable().default(null),
});

/** Validates the parent ID when moving a project.
 * @property {string | null} parentId - New parent project, or `null` to move the project to the root.
 */
export const moveProjectSchema = z.object({
  parentId: z.string().nullable(),
});

/** Accepts updates to project details or persisted tree expansion state.
 * @property {string} [title] - New project title.
 * @property {string} [description] - New project description.
 * @property {boolean} [isExpanded] - Whether child projects should be shown.
 */
export const patchProjectSchema = z
  .object({
    title: z.string().trim().min(1).optional(),
    description: z.string().max(20000).optional(),
    isExpanded: z.boolean().optional(),
  })
  .refine(
    (patch) => patch.title !== undefined || patch.description !== undefined || patch.isExpanded !== undefined,
  );

/** Identifies the two neighbors between which to place a project or section.
 * @property {string | null} beforeId - Neighbor to place the entity before, or `null`.
 * @property {string | null} afterId - Neighbor to place the entity after, or `null`.
 */
export const reorderProjectSchema = z.object({
  beforeId: z.string().nullable(),
  afterId: z.string().nullable(),
});
/** Reuses project neighbor validation for section ordering. */
export const reorderSectionSchema = reorderProjectSchema;

/** Validates a new, non-empty section title.
 * @property {string} title - New section title.
 */
export const patchSectionSchema = z.object({
  title: z.string().trim().min(1),
});

/** Validates whether a project should be archived.
 * @property {boolean} archived - Whether the project should be archived.
 */
export const archiveProjectSchema = z.object({ archived: z.boolean() });
