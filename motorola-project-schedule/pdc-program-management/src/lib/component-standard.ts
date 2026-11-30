export const COMPONENT_SHEETS = [
  { slug: "display", title: "Display" },
  { slug: "camera", title: "Camera" },
  { slug: "battery", title: "Battery" },
  { slug: "charger", title: "Charger" },
  { slug: "fps", title: "FPS" },
  { slug: "sensor", title: "Sensor" },
  { slug: "audio", title: "Audio" },
  { slug: "connector", title: "Connector" },
  { slug: "platform", title: "Platform" },
  { slug: "memory", title: "Memory" },
] as const;

export type ComponentSheetSlug = (typeof COMPONENT_SHEETS)[number]["slug"];
export type ComponentSheetTitle = (typeof COMPONENT_SHEETS)[number]["title"];

export const COMPONENT_AGGREGATED_PERMISSION_ID = "component-aggregated";
export const COMPONENT_COLUMNS_PERMISSION_ID = "component-columns";
export const COMPONENT_DETAILS_PERMISSION_ID = "component";

export const COMPONENT_OVERVIEW_SHEETS = [
  { slug: "display", title: "Display" },
  { slug: "camera", title: "Camera" },
  { slug: "audio", title: "Audio" },
  { slug: "battery", title: "Battery" },
  { slug: "fps", title: "FPS" },
  { slug: "charger", title: "Charger" },
] as const;

export type ComponentOverviewSheetTitle = (typeof COMPONENT_OVERVIEW_SHEETS)[number]["title"];

export interface ComponentOverviewKpiRule {
  sheet: ComponentOverviewSheetTitle;
  column: string;
  value: string;
}

export interface ComponentOverviewDefaultFilters {
  designTeams: string[];
  productFamilies: string[];
  launchYears: string[];
}

export interface ComponentOverviewConfig {
  standardValueColors?: Partial<Record<ComponentOverviewSheetTitle, Record<string, { backgroundColor: string; color: string }>>>;
  cardFields: Partial<Record<ComponentOverviewSheetTitle, string[]>>;
  cardTitleFields: Partial<Record<ComponentOverviewSheetTitle, string>>;
  defaultFilters: ComponentOverviewDefaultFilters;
  defaultProjects: string[];
  kpiRules: ComponentOverviewKpiRule[];
}

export function isStandardOrSpecialHeader(header: string): boolean {
  const normalized = header.trim().toLowerCase().replace(/\s+/g, " ");
  return normalized === "standard or special" || normalized === "standard or specail";
}

export function normalizeStandardValueColors(input: unknown): NonNullable<ComponentOverviewConfig["standardValueColors"]> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  return Object.fromEntries(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
    const values = (input as Record<string, unknown>)[title];
    const entries = values && typeof values === "object" && !Array.isArray(values) ? Object.entries(values) : [];
    return [title, Object.fromEntries(entries.filter(([value, style]) => value.trim() && value.length <= 500
      && style && typeof style === "object" && /^#[0-9a-f]{6}$/i.test(style.backgroundColor)
      && /^#[0-9a-f]{6}$/i.test(style.color)).map(([value, style]) => [value, { backgroundColor: style.backgroundColor, color: style.color }]))];
  }));
}

export interface ComponentOverviewData {
  revision?: string;
  tables: Array<{ sheet: ComponentOverviewSheetTitle; headers: string[]; rows: string[][] }>;
  config: ComponentOverviewConfig;
}

export interface ComponentAggregationConfig {
  groupName: string;
  groupBy: string[];
  categoryBy: string[];
  cardFields: string[];
  detailGroupBy: string[];
  detailMetric: "count" | "distinct" | "average" | "sum";
  detailMetricField: string;
  cardOrder?: Record<string, string[]>;
  exclusions?: { field: string; values: string[] }[];
}

export function componentExclusions(input: unknown, headers?: string[]): NonNullable<ComponentAggregationConfig["exclusions"]> {
  if (!Array.isArray(input)) return [];
  const rules = new Map<string, Set<string>>();
  for (const rule of input) {
    if (!rule || typeof rule.field !== "string" || !rule.field.trim() || (headers && !headers.includes(rule.field)) || !Array.isArray(rule.values)) continue;
    const values = rules.get(rule.field) ?? new Set<string>();
    for (const v of rule.values) if (typeof v === "string") values.add(v.trim());
    rules.set(rule.field, values);
  }
  return Array.from(rules, ([field, values]) => ({ field, values: [...values] }));
}

export function componentAggregateRows(headers: string[], rows: string[][], exclusions: ComponentAggregationConfig["exclusions"]) {
  const rules = componentExclusions(exclusions, headers).filter(rule => rule.values.length)
    .map(rule => ({ index: headers.indexOf(rule.field), values: new Set(rule.values) }));
  return rules.length ? rows.filter(row => !rules.some(rule => rule.values.has((row[rule.index] ?? "").trim()))) : rows;
}

export interface ComponentTableData {
  revision?: string;
  sheet: ComponentSheetTitle;
  headers: string[];
  rows: string[][];
  config: ComponentAggregationConfig;
}

export function componentAggregationFields(fields: string[], headers: string[]): string[] {
  return [...new Set(fields.filter(field => field.trim() && headers.includes(field)))];
}

const COMPONENT_PROJECT_HEADERS = new Set([
  "project",
  "project name",
  "product",
  "product name",
  "项目",
  "项目名",
  "项目名称",
  "产品名称",
]);

export function isComponentProjectHeader(header: string): boolean {
  const normalized = header.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  return COMPONENT_PROJECT_HEADERS.has(normalized);
}

export function componentProjectColumnIndex(headers: string[]): number {
  return headers.findIndex(isComponentProjectHeader);
}

export function componentSheetFromSlug(slug: string) {
  return COMPONENT_SHEETS.find((sheet) => sheet.slug === slug.toLowerCase()) ?? null;
}

export function componentHeaderPermissionId(slug: ComponentSheetSlug): string {
  return `component-header-${slug}`;
}
