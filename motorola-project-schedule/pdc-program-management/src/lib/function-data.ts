export const FUNCTION_DATA_DEFAULT_HEADERS = [
  "Project",
  "Metric",
  "Value",
  "Unit",
  "Owner",
  "Updated at",
  "Notes",
] as const;

export const BB_FUNCTION_SHEETS = [
  { id: "thermal-mdu30", title: "Thermal MDU30 " }, // The live tab has a trailing space.
  { id: "thermal-capacity", title: "Thermal 散热能力" },
  { id: "phone-charging", title: "Phone Charging" },
  { id: "watch-charging", title: "Watch Charging" },
  { id: "earbuds-charging", title: "Earbus Charging" }, // Exact workbook tab name.
] as const;

export function isBbCharging(source: string | undefined, category: string) {
  return source === "bb" && ["phone-charging", "watch-charging", "earbuds-charging"].includes(category);
}

export const ANT_FUNCTION_SECTIONS = {
  phone: ["ANT Basic Information", "WWAN Performance", "WLAN/GPS/BT Performance", "Premium Technology"],
  earbuds: ["ANT Basic Information", "WLAN/GPS/BT Performance", "Premium Technology"],
  watch: ["ANT Basic Information", "WWAN Performance", "WLAN/GPS/BT Performance", "Premium Technology"],
  tag: ["ANT Basic Information", "WLAN/GPS/BT Performance", "Premium Technology"],
} as const;

export const FUNCTION_DATA_SHEETS = {
  bb: BB_FUNCTION_SHEETS,
  me: [
    { id: "phone", title: "Phone" },
    { id: "watch", title: "Watch" },
  ],
  rf: [
    { id: "rffe", title: "RFFE" },
    { id: "data", title: "RF Data" },
  ],
  ant: [
    { id: "phone", title: "Phone" },
    { id: "earbuds", title: "Earbuds" },
    { id: "watch", title: "Watch" },
    { id: "tag", title: "Tag" },
  ],
  audio: [
    { id: "phone", title: "Phone" },
    { id: "earbuds", title: "Earbus" },
    { id: "watch", title: "Watch" },
    { id: "tag", title: "Tag" },
  ],
} as const;

export type FunctionDataSource = keyof typeof FUNCTION_DATA_SHEETS;

export function functionProjectColumn(headers: string[], source: string, category: string): number {
  return headers.findIndex((header) => {
    const name = header.trim().toLowerCase();
    return name === "project" || (source === "me" && category === "watch" && name === "product name");
  });
}

export function isAudioNumericColumn(category: string, header: string): boolean {
  if (!["phone", "earbuds", "watch", "tag"].includes(category)) return false;
  const name = header.trim().toLowerCase().replace(/\s+/g, "");
  return name !== "project" && (category !== "earbuds" || (name !== "india/non-india" && name !== "obs/tws"));
}

export interface FunctionTableData {
  sheet: string;
  headers: string[];
  rows: string[][];
  hasHeaderRow: boolean;
}

export function functionSheetFromCategory(source: string, category: string) {
  if (!(source in FUNCTION_DATA_SHEETS)) return null;
  const sheets = FUNCTION_DATA_SHEETS[source as FunctionDataSource] as readonly { id: string; title: string }[];
  return sheets.find((sheet) => sheet.id === category) ?? null;
}
