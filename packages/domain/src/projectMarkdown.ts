/** A task parsed from the editable project checklist Markdown.
 * @property {string} title Task title.
 * @property {boolean} completed Whether the checkbox is marked complete.
 * @property {Array<ProjectMarkdownTask>} children Nested checklist tasks.
 */
export type ProjectMarkdownTask = {
  title: string;
  completed: boolean;
  children: Array<ProjectMarkdownTask>;
};

/** A section and its checklist tasks parsed from project Markdown.
 * @property {string} title Section title.
 * @property {Array<ProjectMarkdownTask>} tasks Top-level tasks in the section.
 */
export type ProjectMarkdownSection = {
  title: string;
  tasks: Array<ProjectMarkdownTask>;
};

/** Parsed project Markdown content.
 * @property {string} title Project title from the level-one heading.
 * @property {Array<ProjectMarkdownTask>} tasks Top-level tasks outside sections.
 * @property {Array<ProjectMarkdownSection>} sections Sections in document order.
 */
export type ParsedProjectMarkdown = {
  title: string;
  tasks: Array<ProjectMarkdownTask>;
  sections: Array<ProjectMarkdownSection>;
};

/** Result of validating the supported project checklist Markdown format.
 * @property {boolean} valid Whether parsing succeeded.
 * @property {ParsedProjectMarkdown} [value] Parsed project content when valid.
 * @property {string} [error] Human-readable validation error when invalid.
 */
export type ProjectMarkdownParseResult =
  | { valid: true; value: ParsedProjectMarkdown }
  | { valid: false; error: string };

/** Validates and parses project headings, sections, and nested checkbox tasks.
 * @param {string} markdown Edited Markdown document.
 * @returns {ProjectMarkdownParseResult} Parsed content or the first structural validation error.
 */
export const parseProjectMarkdown = (markdown: string): ProjectMarkdownParseResult => {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const firstContentIndex = lines.findIndex((line) => line.trim().length > 0);
  if (firstContentIndex < 0)
    return { valid: false, error: "Add a project title and at least one Markdown heading." };
  const titleMatch = /^#\s+(.+?)\s*$/.exec(lines[firstContentIndex] ?? "");
  if (titleMatch === null)
    return { valid: false, error: `Line ${firstContentIndex + 1}: start with a # Project title heading.` };

  const tasks: Array<ProjectMarkdownTask> = [];
  const sections: Array<ProjectMarkdownSection> = [];
  const sectionNames = new Set<string>();
  let currentSection: ProjectMarkdownSection | null = null;
  let taskAncestors: Array<ProjectMarkdownTask> = [];

  for (let index = firstContentIndex + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim().length === 0 || line.trim() === "_No tasks._") continue;

    const sectionMatch = /^##\s+(.+?)\s*$/.exec(line);
    if (sectionMatch !== null) {
      const title = sectionMatch[1]?.trim() ?? "";
      const normalizedTitle = title.toLocaleLowerCase();
      if (title.length === 0)
        return { valid: false, error: `Line ${index + 1}: section title cannot be empty.` };
      if (sectionNames.has(normalizedTitle))
        return { valid: false, error: `Line ${index + 1}: section “${title}” appears more than once.` };
      sectionNames.add(normalizedTitle);
      currentSection = { title, tasks: [] };
      sections.push(currentSection);
      taskAncestors = [];
      continue;
    }

    const taskMatch = /^( *)- \[([ xX])\] (.+?)\s*$/.exec(line);
    if (taskMatch === null) {
      return {
        valid: false,
        error: `Line ${index + 1}: use “- [ ] Task” or “## Section” syntax.`,
      };
    }
    const indentation = taskMatch[1]?.length ?? 0;
    if (indentation % 2 !== 0) {
      return { valid: false, error: `Line ${index + 1}: indent subtasks using two spaces per level.` };
    }
    const depth = indentation / 2;
    if (depth > taskAncestors.length) {
      return { valid: false, error: `Line ${index + 1}: a subtask needs a task directly above it.` };
    }
    const title = taskMatch[3]?.trim() ?? "";
    if (title.length === 0) return { valid: false, error: `Line ${index + 1}: task title cannot be empty.` };
    const task: ProjectMarkdownTask = {
      title,
      completed: taskMatch[2]?.toLowerCase() === "x",
      children: [],
    };
    if (depth === 0) (currentSection?.tasks ?? tasks).push(task);
    else taskAncestors[depth - 1]?.children.push(task);
    taskAncestors = [...taskAncestors.slice(0, depth), task];
  }

  return {
    valid: true,
    value: { title: titleMatch[1]?.trim() ?? "", tasks, sections },
  };
};
