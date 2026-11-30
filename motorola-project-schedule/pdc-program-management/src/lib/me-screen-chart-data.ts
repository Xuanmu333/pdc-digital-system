type Project = { project: string; productFamily: string; launchDate: string };
type RatioPoint = { project: string; launchDate: string; housing: number | null; lens: number | null };

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const compareProjects = (a: RatioPoint, b: RatioPoint) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project);

function parseRatio(value: string | undefined): number | null {
  const text = value?.trim().replaceAll(",", "").replace(/%$/, "").trim() ?? "";
  if (!text || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export function meScreenRatioColumns(headers: string[]) {
  return {
    project: headers.findIndex((header) => ["project", "productname"].includes(normalizeHeader(header))),
    housing: headers.findIndex((header) => normalizeHeader(header) === "aatohousingratio"),
    lens: headers.findIndex((header) => normalizeHeader(header) === "aatolensratio"),
  };
}

export function meScreenRatioGroups(headers: string[], rows: string[][], projects: Project[]) {
  const columns = meScreenRatioColumns(headers);
  if (columns.project < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const values = new Map<string, { housing: number[]; lens: number[] }>();
  for (const row of rows) {
    const project = row[columns.project]?.trim();
    if (!project) continue;
    const entry = values.get(project) ?? { housing: [], lens: [] };
    const housing = columns.housing < 0 ? null : parseRatio(row[columns.housing]);
    const lens = columns.lens < 0 ? null : parseRatio(row[columns.lens]);
    if (housing !== null && housing >= 0) entry.housing.push(housing);
    if (lens !== null && lens >= 0) entry.lens.push(lens);
    values.set(project, entry);
  }
  const average = (numbers: number[]) => numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
  const groups = new Map<string, RatioPoint[]>();
  for (const [project, value] of values) {
    const info = metadata.get(project);
    const family = info?.productFamily || "Uncategorized";
    groups.set(family, [...(groups.get(family) ?? []), {
      project,
      launchDate: info?.launchDate ?? "",
      housing: average(value.housing),
      lens: average(value.lens),
    }]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, points]) => ({
    family,
    points: points.sort(compareProjects),
  }));
}
