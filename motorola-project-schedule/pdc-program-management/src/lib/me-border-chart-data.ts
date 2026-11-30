type Project = { project: string; productFamily: string; launchDate: string };
type BorderMode = "phone" | "cg";
type BorderPoint = { project: string; launchDate: string; phone: (number | null)[]; cg: (number | null)[] };

export const ME_BORDER_FIELDS = {
  phone: ["Phone Top Border", "Phone Bot Border", "Phone Side Border"],
  cg: ["CG Top Border", "CG Bot Border", "CG Side Border"],
} as const;

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function parseBorder(value: string | undefined): number | null {
  const text = value?.trim().replaceAll(",", "") ?? "";
  if (!text || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function meBorderColumns(headers: string[]) {
  const find = (label: string) => headers.findIndex((header) => normalizeHeader(header).startsWith(normalizeHeader(label)));
  return {
    project: headers.findIndex((header) => normalizeHeader(header) === "project"),
    phone: ME_BORDER_FIELDS.phone.map(find),
    cg: ME_BORDER_FIELDS.cg.map(find),
  };
}

export function meBorderGroups(headers: string[], rows: string[][], projects: Project[]) {
  const columns = meBorderColumns(headers);
  if (columns.project < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const values = new Map<string, Record<BorderMode, number[][]>>();
  for (const row of rows) {
    const project = row[columns.project]?.trim();
    if (!project) continue;
    const entry = values.get(project) ?? { phone: [[], [], []], cg: [[], [], []] };
    for (const mode of ["phone", "cg"] as const) {
      columns[mode].forEach((column, index) => {
        const value = column < 0 ? null : parseBorder(row[column]);
        if (value !== null) entry[mode][index].push(value);
      });
    }
    values.set(project, entry);
  }
  const average = (numbers: number[]) => numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
  const groups = new Map<string, BorderPoint[]>();
  for (const [project, valuesByMode] of values) {
    const info = metadata.get(project);
    const family = info?.productFamily || "Uncategorized";
    groups.set(family, [...(groups.get(family) ?? []), {
      project,
      launchDate: info?.launchDate ?? "",
      phone: valuesByMode.phone.map(average),
      cg: valuesByMode.cg.map(average),
    }]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, points]) => ({
    family,
    points: points.sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project)),
  }));
}

export function meWatchBorderColumns(headers: string[]) {
  return {
    project: headers.findIndex((header) => normalizeHeader(header) === "productname"),
    width: headers.findIndex((header) => normalizeHeader(header) === "sideborderwmm"),
    length: headers.findIndex((header) => normalizeHeader(header) === "sideborderlmm"),
  };
}

export function meWatchBorderGroups(headers: string[], rows: string[][], projects: Project[]) {
  const columns = meWatchBorderColumns(headers);
  if (columns.project < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const values = new Map<string, { width: number[]; length: number[] }>();
  for (const row of rows) {
    const project = row[columns.project]?.trim();
    if (!project) continue;
    const entry = values.get(project) ?? { width: [], length: [] };
    const width = columns.width < 0 ? null : parseBorder(row[columns.width]);
    const length = columns.length < 0 ? null : parseBorder(row[columns.length]);
    if (width !== null) entry.width.push(width);
    if (length !== null) entry.length.push(length);
    values.set(project, entry);
  }
  const average = (numbers: number[]) => numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
  const groups = new Map<string, { project: string; launchDate: string; width: number | null; length: number | null }[]>();
  for (const [project, valuesBySide] of values) {
    const info = metadata.get(project);
    const family = info?.productFamily || "Uncategorized";
    groups.set(family, [...(groups.get(family) ?? []), {
      project,
      launchDate: info?.launchDate ?? "",
      width: average(valuesBySide.width),
      length: average(valuesBySide.length),
    }]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, points]) => ({
    family,
    points: points.sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project)),
  }));
}
