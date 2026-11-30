import { splitRoadmapCellProjects } from "@/lib/roadmap-projects";
import type { RoadmapData } from "@/lib/sheets";

export type PrototypeRecord = {
  product: string;
  scope: string;
  design: string;
  refresh: "New" | "Refresh";
  family: string;
  year: number;
  launchMonth: string;
  buOnly: number | null;
  nonBu: number | null;
};

export type PrototypeOverview = {
  records: PrototypeRecord[];
  families: string[];
  years: number[];
  scopes: string[];
  designs: string[];
  config: PrototypeConfig;
};

export type PrototypeFilterKey = "designs" | "scopes" | "businessUnits" | "refresh" | "families" | "years";
export type PrototypeFilters = Record<PrototypeFilterKey, string[]>;
export type PrototypeConfig = { defaultFilters: PrototypeFilters; familyOrder: string[] };

export function defaultPrototypeConfig(data: Pick<PrototypeOverview, "designs" | "scopes" | "families" | "years">): PrototypeConfig {
  const preferred = ["Signature", "Razr", "Moto Edge", "Moto G", "FCNT"].filter((family) => data.families.includes(family));
  return {
    defaultFilters: {
      designs: data.designs.includes("In-house") ? ["In-house"] : data.designs,
      scopes: data.scopes.filter((scope) => ["GLOBAL", "NA", "ROW"].includes(scope)),
      businessUnits: ["BU only"],
      refresh: ["New"],
      families: data.families.filter((family) => family !== "Uncategorized"),
      years: data.years.map(String),
    },
    familyOrder: [...preferred, ...data.families.filter((family) => !preferred.includes(family))],
  };
}

export function normalizePrototypeConfig(data: Pick<PrototypeOverview, "designs" | "scopes" | "families" | "years">, value: unknown): PrototypeConfig {
  const fallback = defaultPrototypeConfig(data);
  if (!value || typeof value !== "object") return fallback;
  const source = value as Partial<PrototypeConfig> & { leftFamilies?: unknown; rightFamilies?: unknown };
  const filters = source.defaultFilters;
  const allowed: Record<PrototypeFilterKey, string[]> = {
    designs: data.designs,
    scopes: data.scopes,
    businessUnits: ["BU only", "Non-BU"],
    refresh: ["New", "Refresh"],
    families: data.families,
    years: data.years.map(String),
  };
  const clean = (values: unknown, options: string[]) => Array.isArray(values)
    ? [...new Set(values.filter((item): item is string => typeof item === "string" && options.includes(item)))]
    : null;
  const defaultFilters = Object.fromEntries((Object.keys(allowed) as PrototypeFilterKey[]).map((key) => [
    key, clean(filters?.[key], allowed[key]) ?? fallback.defaultFilters[key],
  ])) as PrototypeFilters;
  const legacyOrder = [...(clean(source.leftFamilies, data.families) ?? []), ...(clean(source.rightFamilies, data.families) ?? [])];
  const savedOrder = clean(source.familyOrder, data.families) ?? (legacyOrder.length ? legacyOrder : fallback.familyOrder);
  const familyOrder = [...new Set([...savedOrder, ...data.families])];
  return {
    defaultFilters,
    familyOrder,
  };
}

export function roadmapProjectMonths(roadmap: RoadmapData): Map<string, string> {
  const projects = new Map<string, string>();
  for (const month of [...roadmap.months].sort()) {
    for (const price of roadmap.prices) {
      for (const project of splitRoadmapCellProjects(roadmap.cells[price]?.[month])) {
        if (!projects.has(project)) projects.set(project, month);
      }
    }
  }
  return projects;
}

export function prototypeYearFromProduct(product: string): number | null {
  const suffix = product.match(/_(20\d{2}|\d{2})$/)?.[1];
  if (!suffix) return null;
  return suffix.length === 2 ? 2000 + Number(suffix) : Number(suffix);
}

export function selectedPrototypeValue(record: PrototypeRecord, businessUnits: string[]): number | null {
  if (!businessUnits.length) return null;
  if (businessUnits.includes("BU only") && record.buOnly === null) return null;
  if (businessUnits.includes("Non-BU") && record.nonBu === null) return null;
  return (businessUnits.includes("BU only") ? record.buOnly ?? 0 : 0)
    + (businessUnits.includes("Non-BU") ? record.nonBu ?? 0 : 0);
}

export function yearlyPrototypeSummary(records: PrototypeRecord[], years: number[], businessUnits: string[]) {
  const averages = new Map<number, number>();
  for (const year of years) {
    const values = records.filter((record) => record.year === year)
      .map((record) => selectedPrototypeValue(record, businessUnits))
      .filter((value): value is number => value !== null);
    if (values.length) averages.set(year, values.reduce((sum, value) => sum + value, 0) / values.length);
  }
  return years.filter((year) => averages.has(year)).map((year) => ({
    year,
    average: averages.get(year)!,
    yoy: averages.has(year - 1) && averages.get(year - 1)! !== 0
      ? ((averages.get(year)! - averages.get(year - 1)!) / averages.get(year - 1)!) * 100
      : null,
  }));
}
