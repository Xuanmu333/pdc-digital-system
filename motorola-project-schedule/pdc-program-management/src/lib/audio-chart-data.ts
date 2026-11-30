export function parseAudioChartNumber(value: string | undefined): number | null {
  const text = value?.trim().replaceAll(",", "");
  if (!text || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export function parseAudioChartPercent(value: string | undefined): number | null {
  const text = value?.trim();
  return parseAudioChartNumber(text?.endsWith("%") ? text.slice(0, -1) : text);
}

export function compareAudioProjects(a: { project: string; launchDate: string }, b: { project: string; launchDate: string }): number {
  return (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project);
}

export function audioScatterX(value: number, min: number, max: number, reverse = false): number {
  const position = (value - min) / (max - min);
  return reverse ? 1 - position : position;
}

export const EARBUDS_PCC_AXES = ["PCC_20-100Hz", "PCC_300-1kHz", "PCC_1.5k-4K", "PCC_6k-10kHz", "PCC_10.6kHz-15kHz"];

export function averagePccMetric(headers: string[], rows: string[][], header: string): number | null {
  const column = headers.findIndex((name) => name.trim() === header);
  if (column < 0) return null;
  const values = rows.map((row) => parseAudioChartNumber(row[column])).filter((value): value is number => value !== null && value >= -1 && value <= 1);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function pccProjectSeries(headers: string[], rows: string[][]) {
  const projectColumn = headers.findIndex((header) => header.trim().toLowerCase() === "project");
  if (projectColumn < 0) return [];
  const grouped = new Map<string, string[][]>();
  for (const row of rows) {
    const project = row[projectColumn]?.trim();
    if (!project) continue;
    grouped.set(project, [...(grouped.get(project) ?? []), row]);
  }
  return [...grouped].map(([project, records]) => ({
    project,
    values: EARBUDS_PCC_AXES.map((axis) => averagePccMetric(headers, records, axis)),
  }));
}
