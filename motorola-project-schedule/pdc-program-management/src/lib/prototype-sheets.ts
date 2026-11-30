import "server-only";

import { google } from "googleapis";
import { readClassifications } from "@/lib/project-classification-store";
import { normalizePrototypeConfig, prototypeYearFromProduct, roadmapProjectMonths, type PrototypeConfig, type PrototypeOverview, type PrototypeRecord } from "@/lib/prototype-model";
import { readOnepageProjectMeta, readRoadmap } from "@/lib/sheets";
import { createReadCache } from "@/lib/read-cache";

export const PROTOTYPE_SPREADSHEET_ID = process.env.PROTOTYPE_SPREADSHEET_ID ?? "16oaCe6JwImTeP853MEFFYnuEDYSfp4EfmMg0neNKIp8";
const SETTINGS_SHEET = "Prototype Settings";

function getSheets() {
  return google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) });
}

async function readPrototypeConfig(sheets: ReturnType<typeof getSheets>): Promise<unknown> {
  try {
    const response = await sheets.spreadsheets.values.get({ spreadsheetId: PROTOTYPE_SPREADSHEET_ID, range: `'${SETTINGS_SHEET}'!B2` });
    return JSON.parse(String(response.data.values?.[0]?.[0] ?? "null"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Unable to parse range") && message.includes(SETTINGS_SHEET)) return null;
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export async function savePrototypeConfig(config: PrototypeConfig): Promise<void> {
  const sheets = getSheets();
  const metadata = await sheets.spreadsheets.get({ spreadsheetId: PROTOTYPE_SPREADSHEET_ID, fields: "sheets.properties.title" });
  if (!metadata.data.sheets?.some((sheet) => sheet.properties?.title === SETTINGS_SHEET)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: PROTOTYPE_SPREADSHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: SETTINGS_SHEET, hidden: true } } }] },
    });
  }
  await sheets.spreadsheets.values.update({
    spreadsheetId: PROTOTYPE_SPREADSHEET_ID,
    range: `'${SETTINGS_SHEET}'!A1:B2`,
    valueInputOption: "RAW",
    requestBody: { values: [["Setting", "Value"], ["Overview defaults", JSON.stringify(config)]] },
  });
  prototypeReadCache.invalidate();
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(String(value).replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadPrototypeOverview(): Promise<PrototypeOverview> {
  const sheets = getSheets();
  const [response, roadmap, onepage, storedConfig, options] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId: PROTOTYPE_SPREADSHEET_ID, range: "Prototype!A:F", valueRenderOption: "UNFORMATTED_VALUE" }),
    readRoadmap(),
    readOnepageProjectMeta(),
    readPrototypeConfig(sheets),
    readClassifications(),
  ]);
  const rows = response.data.values ?? [];
  const headers = rows[0] ?? [];
  const required = ["Scope", "Design", "New or Refresh", "Product", "BU only", "Non-BU"];
  if (required.some((header, index) => headers[index] !== header)) throw new Error("Prototype sheet columns do not match the expected headers");

  const roadmapMonths = roadmapProjectMonths(roadmap);
  const records: PrototypeRecord[] = rows.slice(1).flatMap((row) => {
    const product = String(row[3] ?? "").trim();
    const year = prototypeYearFromProduct(product);
    if (!roadmapMonths.has(product) || year === null) return [];
    const rawRefresh = String(row[2] ?? "").trim().toLowerCase();
    if (rawRefresh !== "new" && rawRefresh !== "refresh") return [];
    const family = onepage[product]?.productFamily || "Uncategorized";
    return [{
      product,
      scope: String(row[0] ?? "").trim().toUpperCase(),
      design: String(row[1] ?? "").trim(),
      refresh: rawRefresh === "new" ? "New" : "Refresh",
      family,
      year,
      launchMonth: roadmapMonths.get(product)!,
      buOnly: numberOrNull(row[4]),
      nonBu: numberOrNull(row[5]),
    }];
  });
  const presentFamilies = new Set(records.map((record) => record.family));
  const roadmapFamilies = new Set(Object.values(onepage).map((item) => item.productFamily).filter(Boolean));
  const families = [...new Set([...options.filter(r=>r.kind==="family").map(r=>r.name), ...roadmapFamilies])].filter((family) => family !== "Uncategorized");
  if (presentFamilies.has("Uncategorized")) families.push("Uncategorized");
  const overview = {
    records,
    families,
    years: [...new Set(records.map((record) => record.year))].sort((a, b) => a - b),
    scopes: [...new Set(records.map((record) => record.scope))].filter(Boolean).sort(),
    designs: [...new Set(records.map((record) => record.design))].filter(Boolean).sort(),
  };
  return { ...overview, config: normalizePrototypeConfig(overview, storedConfig) };
}

const prototypeReadCache = createReadCache(30_000, loadPrototypeOverview, 5_000);
export function invalidatePrototypeProjectNames() { prototypeReadCache.invalidate(); }

export function readPrototypeOverview(): Promise<PrototypeOverview> {
  return prototypeReadCache.get();
}
