import type { Project } from "@todoist-clone/domain";
import { describe, expect, it } from "vitest";
import { projectTreeOrder, visibleProjectTree } from "./projectTree";

/** Creates a project with stable defaults for tree visibility tests.
 * @param {Partial<Project> & Pick<Project, "id" | "title">} values Project overrides.
 * @returns A complete project.
 */
const project = (values: Partial<Project> & Pick<Project, "id" | "title">): Project => ({
  description: "",
  archived: false,
  isExpanded: true,
  parentId: null,
  lexicalOrder: "U",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...values,
});

describe("visibleProjectTree", () => {
  it("hides descendants under collapsed projects and restores them after expansion", () => {
    const projects = [
      project({ id: "root", title: "Root", isExpanded: false }),
      project({ id: "child", title: "Child", parentId: "root" }),
      project({ id: "grandchild", title: "Grandchild", parentId: "child" }),
      project({ id: "other", title: "Other" }),
    ];

    expect(visibleProjectTree(projectTreeOrder(projects)).map((item) => item.id)).toEqual(["root", "other"]);
    expect(
      visibleProjectTree(projectTreeOrder(projects.map((item) => ({ ...item, isExpanded: true })))).map(
        (item) => item.id,
      ),
    ).toEqual(["root", "child", "grandchild", "other"]);
  });
});
