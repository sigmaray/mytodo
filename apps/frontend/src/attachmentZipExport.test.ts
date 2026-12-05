import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { task } from "./test/dataFixtures";
import { collectAttachmentZipEntries, createAttachmentZipBlob } from "./attachmentZipExport";

afterEach(() => vi.unstubAllGlobals());

describe("attachment ZIP export", () => {
  it("creates a valid archive with an empty manifest when the scope has no attachments", async () => {
    const archive = await JSZip.loadAsync(await createAttachmentZipBlob("export.json", "{}", []));
    expect(await archive.file("export.json")?.async("string")).toBe("{}");
    expect(await archive.file("manifest.json")?.async("string")).toBe(
      JSON.stringify({ attachments: [] }, null, 2),
    );
    expect(archive.file("attachments/")).toBeNull();
  });

  it("deduplicates attachments and keeps paths safe while preserving original names", () => {
    const taskWithAttachments = task({
      id: "task-1",
      title: "Task with file",
      comments: [
        {
          id: "comment-1",
          body: "See files",
          createdAt: "2026-11-29T00:00:00.000Z",
          attachments: [{ id: "attachment-1", name: "../plan [final].txt", mimeType: "text/plain", size: 4 }],
        },
      ],
    });

    const entries = collectAttachmentZipEntries([taskWithAttachments, taskWithAttachments]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "attachment-1",
      name: "../plan [final].txt",
      taskId: "task-1",
      commentId: "comment-1",
      path: "attachments/attachment-1/_plan [final].txt",
    });
    expect(
      collectAttachmentZipEntries([
        task({
          id: "task-2",
          title: "Malformed metadata",
          comments: [
            {
              id: "comment-2",
              body: "Unsafe id",
              createdAt: "2026-11-29T00:00:00.000Z",
              attachments: [{ id: "../escape", name: "file.txt", mimeType: "text/plain", size: 1 }],
            },
          ],
        }),
      ])[0]?.path,
    ).toBe("attachments/%2E%2E%2Fescape/file.txt");
  });

  it("creates a portable archive with binary content, ownership manifest, and Markdown links target files", async () => {
    const entries = collectAttachmentZipEntries([
      task({
        id: "task-1",
        title: "Task with file",
        comments: [
          {
            id: "comment-1",
            body: "See file",
            createdAt: "2026-11-29T00:00:00.000Z",
            attachments: [{ id: "attachment-1", name: "plan.txt", mimeType: "text/plain", size: 4 }],
          },
        ],
      }),
    ]);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(["data"]),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const blob = await createAttachmentZipBlob("export.json", "{}", entries);
    const archive = await JSZip.loadAsync(blob);
    const manifestFile = archive.file("manifest.json");
    const binaryFile = archive.file("attachments/attachment-1/plan.txt");
    if (manifestFile === null || binaryFile === null) throw new Error("Expected archive entries are missing");
    const manifest = JSON.parse(await manifestFile.async("string")) as {
      attachments: Array<Record<string, unknown>>;
    };

    expect(await archive.file("export.json")?.async("string")).toBe("{}");
    expect(await binaryFile.async("string")).toBe("data");
    expect(manifest.attachments).toEqual([
      {
        id: "attachment-1",
        name: "plan.txt",
        mimeType: "text/plain",
        size: 4,
        taskId: "task-1",
        commentId: "comment-1",
        path: "attachments/attachment-1/plan.txt",
      },
    ]);
    expect(await archive.file("README.txt")?.async("string")).toContain("manifest.json");
    expect(fetchMock).toHaveBeenCalledWith("/attachments/attachment-1", { credentials: "same-origin" });
  });

  it("rejects failed attachment downloads instead of producing a partial archive", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 404, blob: async () => new Blob() })),
    );
    const entries = collectAttachmentZipEntries([
      task({
        id: "task-1",
        title: "Task with file",
        comments: [
          {
            id: "comment-1",
            body: "Missing file",
            createdAt: "2026-11-29T00:00:00.000Z",
            attachments: [{ id: "attachment-1", name: "missing.txt", mimeType: "text/plain", size: 1 }],
          },
        ],
      }),
    ]);

    await expect(createAttachmentZipBlob("export.json", "{}", entries)).rejects.toThrow(
      "Could not download attachment “missing.txt” (404).",
    );
  });

  it("rejects attachment responses whose binary size does not match the stored metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob(["short"]) })),
    );
    const entries = collectAttachmentZipEntries([
      task({
        id: "task-1",
        title: "Task with file",
        comments: [
          {
            id: "comment-1",
            body: "Incomplete file",
            createdAt: "2026-11-29T00:00:00.000Z",
            attachments: [{ id: "attachment-1", name: "file.txt", mimeType: "text/plain", size: 20 }],
          },
        ],
      }),
    ]);

    await expect(createAttachmentZipBlob("export.json", "{}", entries)).rejects.toThrow(
      "Attachment “file.txt” was incomplete (5 of 20 bytes).",
    );
  });
});
