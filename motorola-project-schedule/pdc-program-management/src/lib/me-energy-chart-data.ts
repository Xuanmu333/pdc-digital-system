type Project = { project: string; productFamily: string; launchDate: string };
type EnergyPoint = { project: string; launchDate: string; value: number | null };

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function parsePercent(value: string | undefined): number | null {
  const text = value?.trim().replaceAll(",", "").replace(/%$/, "").trim() ?? "";
  if (!text || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function meEnergyColumns(headers: string[]) {
  return {
    project: headers.findIndex((header) => normalizeHeader(header) === "project"),
    energy: headers.findIndex((header) => normalizeHeader(header).startsWith("energytovolume")),
  };
}

export function meEnergyGroups(headers: string[], rows: string[][], projects: Project[]) {
  const columns = meEnergyColumns(headers);
  if (columns.project < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const values = new Map<string, number[]>();
  for (const row of rows) {
    const project = row[columns.project]?.trim();
    if (!project) continue;
    const value = columns.energy < 0 ? null : parsePercent(row[columns.energy]);
    const existing = values.get(project) ?? [];
    values.set(project, value === null ? existing : [...existing, value]);
  }
  const groups = new Map<string, EnergyPoint[]>();
  for (const [project, numbers] of values) {
    const info = metadata.get(project);
    const family = info?.productFamily || "Uncategorized";
    groups.set(family, [...(groups.get(family) ?? []), {
      project,
      launchDate: info?.launchDate ?? "",
      value: numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null,
    }]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, points]) => ({
    family,
    points: points.sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project)),
  }));
}

export function parseWatchVolume(value: string | undefined): number | null {
  const text = value?.trim().replace(/[×xX]/g, "*").replace(/\s+/g, "") ?? "";
  const cylinder = /^[⌀øØφΦ]([\d.]+)\*([\d.]+)$/.exec(text);
  const rectangle = /^([\d.]+)\*([\d.]+)\*([\d.]+)$/.exec(text);
  const dimensions = cylinder ? cylinder.slice(1).map(Number) : rectangle ? rectangle.slice(1).map(Number) : [];
  if (!dimensions.length || dimensions.some((number) => !Number.isFinite(number) || number <= 0)) return null;
  return cylinder ? Math.PI * (dimensions[0] / 2) ** 2 * dimensions[1] : dimensions[0] * dimensions[1] * dimensions[2];
}

export function meWatchEnergyColumns(headers: string[]) {
  return {
    project: headers.findIndex((header) => normalizeHeader(header) === "productname"),
    size: headers.findIndex((header) => normalizeHeader(header).startsWith("sizelxwxh")),
    battery: headers.findIndex((header) => normalizeHeader(header) === "batterymah"),
  };
}

export function meWatchEnergyGroups(headers: string[], rows: string[][], projects: Project[]) {
  const columns = meWatchEnergyColumns(headers);
  if (columns.project < 0) return [];
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const values = new Map<string, number[]>();
  for (const row of rows) {
    const project = row[columns.project]?.trim();
    if (!project) continue;
    const battery = columns.battery < 0 ? null : parsePercent(row[columns.battery]);
    const volume = columns.size < 0 ? null : parseWatchVolume(row[columns.size]);
    const existing = values.get(project) ?? [];
    if (battery !== null && volume !== null) existing.push(battery / volume);
    values.set(project, existing);
  }
  const groups = new Map<string, EnergyPoint[]>();
  for (const [project, numbers] of values) {
    const info = metadata.get(project);
    const family = info?.productFamily || "Uncategorized";
    groups.set(family, [...(groups.get(family) ?? []), {
      project,
      launchDate: info?.launchDate ?? "",
      value: numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null,
    }]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([family, points]) => ({
    family,
    points: points.sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project)),
  }));
}
