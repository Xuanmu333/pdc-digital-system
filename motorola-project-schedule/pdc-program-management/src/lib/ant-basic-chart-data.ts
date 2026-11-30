type Project = { project: string; launchDate: string };

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function antBasicColumns(headers: string[]) {
  return {
    project: headers.findIndex((header) => normalize(header) === "project"),
    top: headers.findIndex((header) => normalize(header) === "topkeepout"),
    bottom: headers.findIndex((header) => normalize(header) === "bottomkeepout"),
  };
}

export function antBasicPoints(headers: string[], rows: string[][], projects: Project[], metric: "top" | "bottom") {
  const columns = antBasicColumns(headers);
  if (columns.project < 0 || columns[metric] < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  return rows.flatMap((row) => {
    const project = row[columns.project]?.trim();
    const raw = row[columns[metric]]?.trim().replaceAll(",", "");
    if (!project || !raw || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) return [];
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return [];
    return [{ project, value, launchDate: metadata.get(project)?.launchDate ?? "" }];
  }).sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project));
}
