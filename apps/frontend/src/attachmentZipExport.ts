import type { Attachment, Task } from "@todoist-clone/domain";

/** Attachment metadata and ownership needed to construct a portable export archive.
 * @property {string} id Stable attachment identifier.
 * @property {string} name Original display name.
 * @property {string} mimeType Declared MIME type.
 * @property {number} size Original file size.
 * @property {string} taskId ID of the task containing the comment.
 * @property {string} commentId ID of the comment containing the attachment.
 * @property {string} path Relative archive path for the binary file.
 */
export type AttachmentZipEntry = Attachment & {
  taskId: string;
  commentId: string;
  path: string;
};

/** Sanitizes a display name for use as one archive path segment.
 * @param {string} name Original display name.
 * @returns A safe filename that retains readable characters.
 */
const safeAttachmentName = (name: string): string => {
  const normalized = name
    .normalize("NFKC")
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180);
  return normalized.length > 0 ? normalized : "attachment";
};

/** Converts a scope title into a readable ZIP download name.
 * @param {string} title Human-readable scope title.
 * @returns A filesystem-safe base name.
 */
export const safeZipBaseName = (title: string): string =>
  safeAttachmentName(title)
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}._-]/gu, "_");

/** Collects attachment files from the selected task scope, deduplicated by stable ID.
 * @param {Array<Task>} tasks Flat tasks included in the export.
 * @returns Attachment entries with stable relative paths and task/comment ownership.
 */
export const collectAttachmentZipEntries = (tasks: Array<Task>): Array<AttachmentZipEntry> => {
  const entries = new Map<string, AttachmentZipEntry>();
  for (const task of tasks) {
    for (const comment of task.comments) {
      for (const attachment of comment.attachments ?? []) {
        if (!entries.has(attachment.id)) {
          const safeId = encodeURIComponent(attachment.id).replaceAll(".", "%2E");
          entries.set(attachment.id, {
            ...attachment,
            taskId: task.id,
            commentId: comment.id,
            path: `attachments/${safeId}/${safeAttachmentName(attachment.name)}`,
          });
        }
      }
    }
  }
  return [...entries.values()];
};

/** Encodes a relative archive path for a Markdown link without encoding its separators.
 * @param {string} path Relative path to encode.
 * @returns URL-safe relative link target.
 */
export const encodeAttachmentMarkdownPath = (path: string): string =>
  path.split("/").map(encodeURIComponent).join("/");

/** Creates a ZIP containing the export document, referenced attachment files, and a manifest.
 * @param {string} documentName Name of the primary Markdown or JSON file.
 * @param {string} document Export document contents.
 * @param {Array<AttachmentZipEntry>} entries Attachments included in this scope.
 * @returns A Blob ready to download.
 * @throws When any attachment request fails so an incomplete archive is never downloaded.
 */
export const createAttachmentZipBlob = async (
  documentName: string,
  document: string,
  entries: Array<AttachmentZipEntry>,
): Promise<Blob> => {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(documentName, document);
  for (const entry of entries) {
    const response = await fetch(`/attachments/${encodeURIComponent(entry.id)}`, {
      credentials: "same-origin",
    });
    if (!response.ok) {
      throw new Error(`Could not download attachment “${entry.name}” (${response.status}).`);
    }
    const binary = await response.blob();
    if (binary.size !== entry.size) {
      throw new Error(`Attachment “${entry.name}” was incomplete (${binary.size} of ${entry.size} bytes).`);
    }
    zip.file(entry.path, binary);
  }

  zip.file(
    "manifest.json",
    JSON.stringify(
      {
        attachments: entries.map(({ id, name, mimeType, size, taskId, commentId, path }) => ({
          id,
          name,
          mimeType,
          size,
          taskId,
          commentId,
          path,
        })),
      },
      null,
      2,
    ),
  );
  zip.file(
    "README.txt",
    [
      "This archive contains an export document and its task comment attachments.",
      `The primary document is ${documentName}.`,
      "manifest.json maps attachment IDs and original metadata to archive paths and their task/comment owners.",
      "Advanced Markdown uses relative links to the files in attachments/.",
      "",
    ].join("\n"),
  );
  return zip.generateAsync({ type: "blob" });
};
