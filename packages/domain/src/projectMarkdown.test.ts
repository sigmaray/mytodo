import { describe, expect, it } from "vitest";
import { parseProjectMarkdown } from "./projectMarkdown";

describe("parseProjectMarkdown", () => {
  it("parses project tasks, sections, nested tasks, and completion markers", () => {
    expect(
      parseProjectMarkdown(
        "# Roadmap\n\n- [ ] Draft\n  - [x] Review\n\n## Next\n\n- [ ] Release\n  - [ ] Announce\n",
      ),
    ).toEqual({
      valid: true,
      value: {
        title: "Roadmap",
        tasks: [
          {
            title: "Draft",
            completed: false,
            children: [{ title: "Review", completed: true, children: [] }],
          },
        ],
        sections: [
          {
            title: "Next",
            tasks: [
              {
                title: "Release",
                completed: false,
                children: [{ title: "Announce", completed: false, children: [] }],
              },
            ],
          },
        ],
      },
    });
  });

  it("accepts empty checklist placeholders and projects without tasks", () => {
    expect(parseProjectMarkdown("# Empty\n\n_No tasks._\n\n## Later\n\n_No tasks._")).toMatchObject({
      valid: true,
      value: { title: "Empty", tasks: [], sections: [{ title: "Later", tasks: [] }] },
    });
  });

  it.each([
    ["a missing title heading", "Task without a heading"],
    ["content outside the supported checklist syntax", "# Roadmap\n\nfree text"],
    ["a subtask without its parent", "# Roadmap\n\n  - [ ] Orphan"],
    ["indentation that is not a two-space level", "# Roadmap\n\n - [ ] Task"],
    ["repeated section titles", "# Roadmap\n\n## Next\n\n## next"],
  ])("rejects %s", (_scenario, markdown) => {
    expect(parseProjectMarkdown(markdown).valid).toBe(false);
  });
});
