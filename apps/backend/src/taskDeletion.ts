import type { TaskRepository } from "./repository";

/** Deletes a task subtree and its private files after the repository deletion succeeds.
 * @param repository User-scoped task repository.
 * @param taskId Root task identifier for the subtree to delete.
 * @param attachmentStorageAvailable Whether private attachment files are configured.
 * @param removeAttachments Removes attachment files by their storage identifiers.
 * @returns Whether the task existed and was deleted.
 */
export const deleteTaskAndAttachments = async (
  repository: TaskRepository,
  taskId: string,
  attachmentStorageAvailable: boolean,
  removeAttachments: (ids: Array<string>) => Promise<unknown>,
): Promise<boolean> => {
  const allTasks = await repository.list();
  /** Collects a task and all descendants from the same user-scoped list snapshot. */
  const collect = (id: string): Array<string> => [
    id,
    ...allTasks.filter((task) => task.parentId === id).flatMap((task) => collect(task.id)),
  ];
  const descendantIds = new Set(collect(taskId));
  const attachmentIds = allTasks
    .filter((task) => descendantIds.has(task.id))
    .flatMap((task) =>
      task.comments.flatMap((comment) => comment.attachments?.map((attachment) => attachment.id) ?? []),
    );
  /** Files are removed only after record deletion, so failed deletes preserve valid attachments. */
  const deleted = await repository.delete(taskId);
  if (deleted && attachmentStorageAvailable) await removeAttachments(attachmentIds);
  return deleted;
};
