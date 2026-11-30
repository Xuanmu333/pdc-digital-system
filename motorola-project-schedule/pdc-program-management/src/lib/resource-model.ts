export const RESOURCE_GROUPS = [
  { id: "pdi-ii", label: "PDI&II", cadence: "month", functions: ["TPM", "BB", "ME", "ANT", "RF"] },
  { id: "pdiii", label: "PDIII", cadence: "month", functions: ["TPM", "BB", "ME", "ANT", "RF", "Audio"] },
  { id: "pdiv", label: "PDIV", cadence: "month", functions: ["TPM", "BB", "ME", "RF", "ANT", "PD KP"] },
] as const;

export const RESOURCE_ARCHIVED_PROJECT = "Archived (unitemized)";

export type ResourceGroupId = (typeof RESOURCE_GROUPS)[number]["id"];
export type ResourceCadence = "month" | "week";
export type CapacityRecord = { group: ResourceGroupId; period: string; function: string; headcount: number };
export type AllocationRecord = { group: ResourceGroupId; period: string; function: string; project: string; fte: number; source?: "roadmap" | "other"; order?: number };
export type ResourceProjectRow = { group: ResourceGroupId; period: string; function: string; project: string; source?: "roadmap" | "other"; order?: number };
export type ArchivedResourceProject = { group: ResourceGroupId; function: string; project: string };
export type ResourceData = { capacities: CapacityRecord[]; allocations: AllocationRecord[]; projectRows: ResourceProjectRow[]; archivedProjects: ArchivedResourceProject[]; projects: string[]; configured: boolean };

export function moveResourceRow<T extends { id: string; function: string }>(rows: T[], sourceId: string, targetId: string, after: boolean): T[] {
  const source = rows.find((row) => row.id === sourceId);
  const target = rows.find((row) => row.id === targetId);
  if (!source || !target || source.id === target.id || source.function !== target.function) return rows;
  const next = rows.filter((row) => row.id !== sourceId);
  const targetIndex = next.findIndex((row) => row.id === targetId);
  next.splice(targetIndex + (after ? 1 : 0), 0, source);
  return next.every((row, index) => row.id === rows[index].id) ? rows : next;
}

export function resourceEntriesInOrder(allocations: AllocationRecord[], projectRows: ResourceProjectRow[]): Array<AllocationRecord | ResourceProjectRow> {
  return [...allocations, ...projectRows].sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER));
}

export function resourceGroup(id: string) {
  return RESOURCE_GROUPS.find((group) => group.id === id) ?? null;
}

export function isValidPeriod(value: string, cadence: ResourceCadence): boolean {
  if (cadence === "month") {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    return Boolean(match && Number(match[2]) >= 1 && Number(match[2]) <= 12);
  }
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  return Boolean(match && Number(match[2]) >= 1 && Number(match[2]) <= 53);
}

export function isoWeek(date: Date): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  utc.setUTCDate(utc.getUTCDate() + 4 - (utc.getUTCDay() || 7));
  const year = utc.getUTCFullYear();
  const first = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((utc.getTime() - first.getTime()) / 86400000) + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function resourcePeriods(year: number, cadence: ResourceCadence): string[] {
  if (cadence === "month") {
    return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
  }
  const periods = new Set<string>();
  for (let day = new Date(Date.UTC(year, 0, 1)); day.getUTCFullYear() === year; day.setUTCDate(day.getUTCDate() + 1)) {
    const period = isoWeek(day);
    if (period.startsWith(`${year}-`)) periods.add(period);
  }
  return [...periods];
}

export function currentResourcePeriod(cadence: ResourceCadence): string {
  const today = new Date();
  return cadence === "month"
    ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`
    : isoWeek(today);
}

export function offsetResourcePeriod(period: string, cadence: ResourceCadence, offset: number): string {
  if (cadence === "month") {
    const [year, month] = period.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1 + offset, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  const [year, week] = period.split("-W").map(Number);
  const mondayOfWeekOne = new Date(Date.UTC(year, 0, 4));
  mondayOfWeekOne.setUTCDate(mondayOfWeekOne.getUTCDate() - ((mondayOfWeekOne.getUTCDay() + 6) % 7) + (week - 1 + offset) * 7);
  return isoWeek(mondayOfWeekOne);
}

export function periodLabel(period: string): string {
  const month = /^(\d{4})-(\d{2})$/.exec(period);
  if (month) return `${month[1]} · ${new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)))}`;
  const week = /^(\d{4})-W(\d{2})$/.exec(period);
  return week ? `${week[1]} · W${week[2]}` : period;
}

export function resourceGap(headcount: number, demand: number): number | null {
  return demand > 0 ? ((headcount - demand) / demand) * 100 : null;
}

export function periodTotals(data: Pick<ResourceData, "capacities" | "allocations">, group: ResourceGroupId, period: string, functionName?: string) {
  const headcount = data.capacities.filter((item) => item.group === group && item.period === period && (!functionName || item.function === functionName))
    .reduce((sum, item) => sum + item.headcount, 0);
  const demand = data.allocations.filter((item) => item.group === group && item.period === period && (!functionName || item.function === functionName))
    .reduce((sum, item) => sum + item.fte, 0);
  return { headcount, demand, gap: resourceGap(headcount, demand) };
}

export function formatFte(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
