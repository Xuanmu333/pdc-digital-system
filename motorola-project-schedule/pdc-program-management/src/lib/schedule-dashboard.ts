export const PROJECT_STATUSES = [
  { key: "high_risk", label: "High Risk" },
  { key: "middle_risk", label: "Middle Risk" },
  { key: "on_track", label: "On Track" },
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number]["key"];

export const PROJECT_PHASES = [
  "Evaluation",
  "TR",
  "EVB",
  "EVT",
  "DVT1",
  "DVT2",
  "PVT",
  "Pilot",
  "Ramp",
  "OK2Ship",
] as const;

export const HW_MILESTONES = [
  "PCL", "ID Fix", "PEL Exit", "TR", "EVB", "EVT", "DVT1", "DVT2",
  "DVT Exit", "PVT", "PVT Exit", "CF", "LE", "TA", "Pilot", "Ramp", "OK2Ship",
] as const;

const SW_BASE_MILESTONES = [
  "MS0 Exit", "MS1 Exit", "Spot Check", "ADR Start", "DF Start",
  "Feature Complete", "SQR3 Exit", "Camera CMS3", "Feature Lock", "SQR4 Exit",
] as const;

const waveMilestones = Array.from({ length: 6 }, (_, index) =>
  ["CF", "LE", "TA"].map((gate) => `Wave${index + 1} ${gate}`),
).flat();

const mrMilestones = Array.from({ length: 13 }, (_, index) =>
  ["CF", "LE", "TA"].map((gate) => `MR${index} ${gate}`),
).flat();

export const SW_MILESTONES = [
  ...SW_BASE_MILESTONES,
  ...waveMilestones,
  ...mrMilestones,
] as const;

export const CAMERA_MILESTONES = [
  "Por Exit", "CMS 1.0", "RT", "CMS 2.0", "BM #1", "FT 2", "BM #2",
  "CMS 2.5", "3rd party Apps tune", "FT 3", "CMS 3.0", "Wave1 CF", "India CF", "MR0",
] as const;

export const HW_HEATMAP_FIELDS = [
  "ME", "BB", "RF", "ANT", "Audio", "Sensor", "Display", "Camera", "BSP/EBL",
  "Thermal", "Charging", "Accessory", "Build", "Material", "ALT/DVT", "Cert",
  "DF/ST", "360", "TITC", "FTY FPY", "Signoff", "CR", "Edart", "NUD",
] as const;

export const SW_HEATMAP_FIELDS = [
  "Overall", "Thermal", "WiSL", "CTS", "A16.R3", "Audio", "Sensor", "Stability",
  "NUDD", "Display", "MME", "BSP/EBL", "AI", "Charging", "Security", "KPI",
  "Camera", "Modem", "Touch", "Performance",
] as const;

const WATCH_SW_HEATMAP_GROUPS = {
  Device: [
    "Function", "UI/UX", "Battery Life", "Stability", "Performance", "Compatibility", "Connectivity",
    "GPS", "Audio", "Modem", "OTA", "Watch Face", "CBS", "Instrumentation", "Localization",
    "Algo - Basic Vital", "Algo - Daily activities", "Algo - Exercise", "Algo - Exercise detection",
    "Algo - Wear detection", "Algo - Fall down Detection", "Algo - Sleep",
  ],
  "CA & Cloud & AI": ["CA: Functions", "CA: UI/UX", "CA: Stability", "CA: Performance", "AI: Functions", "AI: Performance"],
} as const;

const SW_HEATMAP_PROFILES = {
  watch: WATCH_SW_HEATMAP_GROUPS,
  earbuds: { "": [
    "Device FW: Functions", "Device FW: Performance", "App: Functions",
    "Device FW: Compatibility", "Device FW: Battery Life", "App: Performance",
    "Device FW: Stability", "Device FW: Security", "App: Stability",
  ] },
} as const;

export const CAMERA_HEATMAP_GROUPS = {
  HW: ["Module", "Phone", "factory", "supply"],
  IQ: ["KSP Case", "Photo", "Zoom", "Video", "Preview", "3rd App"],
  SW: ["NUDD", "Basic Function", "APP/UI", "CTS/ITS", "SW test"],
  UX: ["KPI", "RAM", "Stability", "Thermal"],
} as const;

export const CAMERA_HEATMAP_FIELDS = Object.entries(CAMERA_HEATMAP_GROUPS).flatMap(
  ([group, fields]) => fields.map((field) => `${group} · ${field}`),
);

export type RiskLevel = "low" | "middle" | "high";
export const HEATMAP_RISK_STYLE: Record<RiskLevel, { label: string; color: string; tint: string }> = {
  low: { label: "Low risk", color: "#28A96B", tint: "#EAF8F0" },
  middle: { label: "Middle risk", color: "#E9A23B", tint: "#FFF5DC" },
  high: { label: "High risk", color: "#E25151", tint: "#FFE9E7" },
};

export function heatmapRisk(value: unknown): RiskLevel | null {
  return value === "low" || value === "middle" || value === "high" ? value : null;
}

export function heatmapRiskStyle(value: unknown) {
  const risk = heatmapRisk(value);
  return risk ? HEATMAP_RISK_STYLE[risk] : { label: "Not rated", color: "#88919D", tint: "#F1F2F4" };
}

type HeatmapCustomOption = { id: string; label: string; risk: RiskLevel | null; standardLabel?:string };
export type HeatmapConfig = { hidden: string[]; custom: HeatmapCustomOption[]; order: string[] };

export const HEATMAP_FIELDS = { "HW Heatmap": HW_HEATMAP_FIELDS, "SW Heatmap": SW_HEATMAP_FIELDS, "Camera Heatmap": CAMERA_HEATMAP_FIELDS };
type HeatmapModule = { id: string; label: string; group?: string };

// Family defaults reuse existing card IDs and weekly storage; no Phone columns are added.
export function familySwHeatmap(profile: keyof typeof SW_HEATMAP_PROFILES, record: Record<string,string>, saved: HeatmapConfig) {
  const groups: Record<string, readonly string[]> = SW_HEATMAP_PROFILES[profile];
  const prefix=profile+"-sw:";
  const comments=parseHeatmapComments(record["Comments Config"]??"");
  const existing=heatmapModules("SW Heatmap",record,saved);
  const standardNames=new Set(Object.values(groups).flat());
  const custom=[...saved.custom], modules:HeatmapModule[]=[], bound=new Set<string>();
  const defaults=new Map<string,string>();
  const hasData=(id:string)=>Boolean(record[id] || record[id+" Label"]?.trim() && record[id+" Label"].trim()!==id || comments[id]);
  for(const [group,labels] of Object.entries(groups)) for(const label of labels){
    const native=SW_HEATMAP_FIELDS.some(s=>s===label), id=native?label:prefix+label;
    let item=existing.find(x=>x.id===id);
    if(!item) item=existing.find(x=>!bound.has(x.id)&&!x.id.startsWith(prefix)&&!standardNames.has(x.id)&&normalizedModuleName(x.label)===normalizedModuleName(label));
    if(!item){item={id,label};custom.push({id,label,risk:null});}
    modules.push({...item,group});bound.add(item.id);defaults.set(item.id,id);
  }
  for(const item of existing) if(!bound.has(item.id)&&(saved.custom.some(c=>c.id===item.id)||hasData(item.id))){
    const group=profile==="watch"?(/^(CA|AI)\s*:/i.test(item.label)?"CA & Cloud & AI":"Device"):"";
    modules.push({...item,group});
  }
  // Old weekly records serialize Phone's default column order even when nobody reordered it.
  const implicit=existing.map(m=>m.id);
  const order=saved.order.length===implicit.length&&saved.order.every((id,i)=>id===implicit[i])?[]:saved.order;
  return {modules,defaults,groupNames:Object.keys(groups),config:{...saved,custom,order}};
}

export function heatmapModules(sheet: keyof typeof HEATMAP_FIELDS, record: Record<string, string>, config: HeatmapConfig): HeatmapModule[] {
  return [...HEATMAP_FIELDS[sheet].map(id => {
    const [group, name] = sheet === "Camera Heatmap" ? id.split(" · ") : ["", id];
    return { id, group, label: record[id + " Label"]?.trim() || name };
  }), ...config.custom];
}

function normalizedModuleName(name: string) {
  return name.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").replace(/\s*·\s*/g, "·");
}

export function matchingHeatmapModule(modules: HeatmapModule[], candidate: Pick<HeatmapModule, "label" | "group">) {
  const name = normalizedModuleName(candidate.label);
  return modules.find(item => {
    const other = normalizedModuleName(item.label);
    if (candidate.group && item.group) return candidate.group === item.group && name === other;
    return name === other || (item.group && name === normalizedModuleName(item.group + " · " + item.label))
      || (candidate.group && other === normalizedModuleName(candidate.group + " · " + candidate.label));
  });
}

export function duplicateHeatmapModule(sheet: string, record: Record<string, string>, profile: keyof typeof SW_HEATMAP_PROFILES | null = null,resolved?:HeatmapModule[]) {
  if (!Object.hasOwn(HEATMAP_FIELDS, sheet)) return null;
  const config = parseHeatmapConfig(record["Options Config"] ?? "");
  const modules=resolved??(profile&&sheet==="SW Heatmap"?familySwHeatmap(profile,record,config).modules:heatmapModules(sheet as keyof typeof HEATMAP_FIELDS, record, config));
  const visible = modules.filter(item => !config.hidden.includes(item.id));
  const seen: HeatmapModule[] = [];
  for (const item of visible) {
    if (seen.some(other => other.id === item.id) || matchingHeatmapModule(seen, item)) return item.label;
    seen.push(item);
  }
  return null;
}

export function parseHeatmapConfig(value: string): HeatmapConfig {
  try {
    const parsed = JSON.parse(value) as Partial<HeatmapConfig>;
    const hidden = Array.isArray(parsed.hidden)
      ? parsed.hidden.filter((field): field is string => typeof field === "string")
      : [];
    const custom = Array.isArray(parsed.custom)
      ? parsed.custom.filter((item): item is HeatmapCustomOption =>
        Boolean(item)
        && typeof item.id === "string"
        && typeof item.label === "string",
      ).map(item => ({ ...item, risk: heatmapRisk(item.risk) }))
      : [];
    const order = Array.isArray(parsed.order)
      ? parsed.order.filter((field): field is string => typeof field === "string")
      : [];
    return { hidden, custom, order };
  } catch {
    return { hidden: [], custom: [], order: [] };
  }
}

export function parseHeatmapComments(value: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

export const ISSUE_FIELDS = {
  "HW Issues": ["Schedule", "Key Issue and Risk"],
  "SW Issues": ["Executive Summary", "Key Issue and Risk"],
  "Camera Issues": [
    "Production Blocker Issues",
    "HW Key Update and Issues",
    "NUDD Key Update and Issues",
    "IQ Key Update and Issues",
    "SW and UX Key Update and Issues",
  ],
} as const;

const issueTableFields = <T extends readonly string[]>(fields: T) =>
  [...fields, ...fields.map((field) => `${field} Format`)];

const SW_REGION_SCHEDULE_FIELDS = ["NA", "PRC", "JP"].flatMap((region) =>
  SW_MILESTONES.flatMap((field) => [`${field} ${region} POR`, `${field} ${region} CWV`]),
);
const SW_REGION_LABEL_FIELDS = ["ROW", "NA", "PRC", "JP"].map((region) => `Region ${region} Label`);

export const SCHEDULE_TABLES = {
  "HW Schedule": ["Project", "Status", "Phase", ...HW_MILESTONES, "Owner", ...HW_MILESTONES.map((field) => `${field} CWV`)],
  "SW Schedule": ["Project", ...SW_MILESTONES, ...SW_MILESTONES.map((field) => `${field} CWV`), "Owner", ...SW_REGION_SCHEDULE_FIELDS, ...SW_REGION_LABEL_FIELDS, "Regions Config"],
  "Camera Schedule": ["Project", ...CAMERA_MILESTONES, ...CAMERA_MILESTONES.map((field) => `${field} CWV`), "Owner"],
  "HW Heatmap": ["Project", ...HW_HEATMAP_FIELDS, "Comments Config", ...HW_HEATMAP_FIELDS.map((field) => `${field} Label`), "Options Config"],
  "SW Heatmap": ["Project", ...SW_HEATMAP_FIELDS, ...SW_HEATMAP_FIELDS.map((field) => `${field} Label`), "Options Config", "Comments Config"],
  "Camera Heatmap": ["Project", ...CAMERA_HEATMAP_FIELDS, "Comments Config", ...CAMERA_HEATMAP_FIELDS.map((field) => `${field} Label`), "Options Config"],
  "HW Issues": ["Project", ...issueTableFields(ISSUE_FIELDS["HW Issues"]), "Blocks Config"],
  "SW Issues": ["Project", ...issueTableFields(ISSUE_FIELDS["SW Issues"]), "Blocks Config"],
  "Camera Issues": ["Project", ...issueTableFields(ISSUE_FIELDS["Camera Issues"]), "Blocks Config"],
} as const;

export type ScheduleSheetName = keyof typeof SCHEDULE_TABLES;
export type StatusHistorySheet = Extract<ScheduleSheetName, `${string} Heatmap` | `${string} Issues`>;

/** Existing HW columns may differ from the legacy defaults. Never relabel data in place. */
export function existingHardwareHeader(values: unknown[]): string[] {
  const header = values.map(value => String(value ?? "").trim());
  if (header[0] !== "Project") throw new Error("HW Schedule 缺少 Project 主键列，请先检查表结构");
  const fields = header.filter(Boolean);
  if (new Set(fields).size !== fields.length) throw new Error("HW Schedule 存在重名字段，无法安全定位日期列");
  return header;
}

export type ScheduleTablesData = Record<
  ScheduleSheetName,
  Record<string, Record<string, string>>
>;

export type ProjectPhase = string;
export type MainSchedule = { version: number; overviewPhase?: ProjectPhase; columns: { id: string; name: string; porField: string; cwvField: string }[] };
export interface ScheduleDashboardData {
  heatmapTemplates?:import("./heatmap-standards").HeatmapTemplate[];
  storageMode?: 'unified';
  projects: string[];
  roadmapProjects: string[];
  projectMeta: Record<string, { designTeam: string; productFamily: string; familyKey?:string; productCategory?:"Phone"|"IoT"|null; launchYear: string }>;
  tables: ScheduleTablesData;
  mainSchedules?: Record<string, MainSchedule>;
  overviewStages?: string[];
  canEdit: boolean;
  canEditScopes?: { hw: boolean; sw: boolean; camera: boolean };
  email: string | null;
  syncWarning?: string;
}
