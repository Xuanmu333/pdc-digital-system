/**
 * A Roadmap cell can contain multiple independent projects, one per line.
 * Normalize them at the data boundary so every downstream picker and view
 * receives project names rather than the cell's combined display value.
 */
export function parseRoadmapCellProjects(value: unknown): { project: string; cancelled: boolean }[] {
  return String(value ?? "")
    .split(/\r\n?|\n/)
    .map((line) => {
      const text = line.trim();
      const cancelled = text.startsWith("~~") && text.endsWith("~~");
      return { project: cancelled ? text.slice(2, -2).trim() : text, cancelled };
    })
    .filter(({ project }) => Boolean(project));
}

export function formatRoadmapCellProjects(projects: { project: string; cancelled: boolean }[]): string {
  return projects.map(({ project, cancelled }) => cancelled ? `~~${project}~~` : project).join("\n");
}

export function splitRoadmapCellProjects(value: unknown): string[] {
  return [...new Set(parseRoadmapCellProjects(value).map(({ project }) => project))];
}
