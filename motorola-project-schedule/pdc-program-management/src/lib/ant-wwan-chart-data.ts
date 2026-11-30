type Project = { project: string; launchDate: string };

export const ANT_WWAN_GROUPS = [
  { title: "LB Average", metrics: [{ key: "lbTrp", title: "LB Average TRP" }, { key: "lbTis", title: "LB Average TIS" }] },
  { title: "MHB Average", metrics: [{ key: "mhbTrp", title: "MHB Average TRP" }, { key: "mhbTis", title: "MHB Average TIS" }] },
  { title: "UHB Average", metrics: [{ key: "uhbTrp", title: "UHB Average TRP" }, { key: "uhbTis", title: "UHB Average TIS" }] },
] as const;
export type AntWwanMetric = typeof ANT_WWAN_GROUPS[number]["metrics"][number]["key"];
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function antWwanColumns(headers: string[]) {
  const column = (name: string) => headers.findIndex(header => normalize(header) === normalize(name));
  return { project: column("Project"), lbTrp: column("LB Average TRP"), lbTis: column("LB Average TIS"), mhbTrp: column("MHB Average TRP"), mhbTis: column("MHB Average TIS"), uhbTrp: column("UHB Average TRP"), uhbTis: column("UHB Average TIS") };
}

export function antWwanPoints(headers: string[], rows: string[][], projects: Project[], metric: AntWwanMetric) {
  for (const group of ANT_WWAN_GROUPS) for (const item of group.metrics) {
    if (item.key === metric) return antPerformancePoints(headers, rows, projects, item.title);
  }
  return [];
}

export function antPerformancePoints(headers: string[], rows: string[][], projects: Project[], title: string) {
  const projectColumn = headers.findIndex(header => normalize(header) === "project");
  const metricColumn = headers.findIndex(header => normalize(header) === normalize(title));
  if (projectColumn < 0 || metricColumn < 0) return [];
  const metadata = new Map(projects.map(project => [project.project, project.launchDate]));
  return rows.flatMap(row => {
    const project = row[projectColumn]?.trim(), raw = row[metricColumn]?.trim().replaceAll(",", "").replaceAll("−", "-");
    if (!project || !raw || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) return [];
    const value = Number(raw);
    return Number.isFinite(value) ? [{ project, value, launchDate: metadata.get(project) ?? "" }] : [];
  }).sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project));
}

/** Signed, zero-based axes with room for labels above positive and below negative bars. */
export function antWwanScale(values: number[]) {
  const low = Math.min(0, ...values), high = Math.max(0, ...values);
  const target = (high - low || 1) * 1.15 / 4, power = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 5, 10].find(n => n * power >= target) ?? 10) * power;
  const min = Math.floor(low * 1.15 / step) * step, max = Math.max(min + step, Math.ceil(high * 1.15 / step) * step);
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => Number((max - index * step).toPrecision(12)));
  return { min, max, ticks };
}
