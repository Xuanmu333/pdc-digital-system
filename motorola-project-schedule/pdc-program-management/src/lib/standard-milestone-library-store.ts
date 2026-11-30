import { google, type sheets_v4 } from "googleapis";
import { catalogFromFields, updateStandardCatalog, copyStandardFields, DEFAULT_STANDARD_FIELDS, STANDARD_CATEGORIES, validateStandardFields, type StandardCatalog, type StandardCategory, type StandardFields } from "./standard-milestone-library";
import { createReadCache } from "./read-cache";
import { fieldOverviewPhase, validOverviewPhase } from "./project-overview-phase";
import { invalidateScheduleDashboard } from "./schedule-dashboard-revision";

const TITLE = "Standard Milestones";
const HEADERS = ["category", "fields_json", "version", "identities_json"];
export type StandardLibrarySnapshot = { fields: StandardFields; catalog: StandardCatalog; version: number };
export class StandardLibraryConflict extends Error {}

function sheetApi() {
  return google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) });
}
const spreadsheetId = () => process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || "1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM";
const defaults = (): StandardLibrarySnapshot => ({ fields: copyStandardFields(DEFAULT_STANDARD_FIELDS), catalog: catalogFromFields(DEFAULT_STANDARD_FIELDS), version: 0 });

function parseRows(rows: unknown[][]): StandardLibrarySnapshot {
  if (!rows.length) return defaults();
  if (HEADERS.slice(0, 3).some((header, index) => rows[0]?.[index] !== header)) throw new Error("Standard field library headers changed.");
  const entries = rows.slice(1).filter(row => row.some(cell => cell !== ""));
  if (entries.length !== STANDARD_CATEGORIES.length) throw new Error("Standard field library categories changed.");
  const values = Object.fromEntries(entries.map(row => {
    if (typeof row[0] !== "string" || !STANDARD_CATEGORIES.includes(row[0] as StandardCategory)) throw new Error("Unknown standard field category.");
    return [row[0], JSON.parse(String(row[1] ?? ""))];
  }));
  const versions = entries.map(row => Number(row[2]));
  if (versions.some(version => !Number.isInteger(version) || version < 1 || version !== versions[0])) throw new Error("Standard field library version changed.");
  const fields = validateStandardFields(values), catalog = catalogFromFields(fields);
  if (entries.some(row => row[3]) && entries.some(row => !row[3])) throw new Error("Standard field identities are incomplete. Review the library before saving.");
  for (const row of entries) if (row[3]) {
    const data = JSON.parse(String(row[3]));
    const category = row[0] as StandardCategory;
    if (data.version !== versions[0] || !Array.isArray(data.entries) || data.entries.some((field: { id?: unknown; name?: unknown; aliases?: unknown }) => typeof field.id !== "string" || !field.id || typeof field.name !== "string" || !Array.isArray(field.aliases) || field.aliases.some(alias => typeof alias !== "string")) || new Set(data.entries.map((field: { id: string }) => field.id)).size !== data.entries.length) throw new Error("Standard field identities require review.");
    catalog[category] = data.entries;
    for (const field of catalog[category]) {
      if (field.overviewPhase !== undefined && (category !== "Main" || !validOverviewPhase(field.overviewPhase))) throw new Error("Invalid Overview phase mapping.");
      if (category === "Main") field.overviewPhase = fieldOverviewPhase(field);
    }
    if (JSON.stringify(catalog[category].filter(field => !field.retired).map(field => field.name)) !== JSON.stringify(fields[category])) throw new Error("Standard field identities do not match names.");
  }
  return { fields, catalog, version: versions[0] };
}

async function load(sheets: sheets_v4.Sheets) {
  const id = spreadsheetId();
  const metadata = await sheets.spreadsheets.get({ spreadsheetId: id, fields: "sheets.properties" });
  const properties = metadata.data.sheets?.flatMap(sheet => sheet.properties ? [sheet.properties] : []) ?? [];
  const existing = properties.find(sheet => sheet.title === TITLE);
  if (!existing) return { snapshot: defaults(), properties };
  const response = await sheets.spreadsheets.values.get({ spreadsheetId: id, range: `'${TITLE}'!A1:${(existing.gridProperties?.columnCount ?? 3) >= 4 ? "D" : "C"}5` });
  return { snapshot: parseRows((response.data.values ?? []) as unknown[][]), properties };
}

const cache = createReadCache(10_000, async () => (await load(sheetApi())).snapshot);
export const readStandardMilestoneLibrary = () => process.env.PDC_DATABASE_ID ? import('./unified-database-store').then(store => store.readUnifiedLibrary()) : cache.get();

let pending: Promise<unknown> = Promise.resolve();
export function saveStandardMilestoneLibrary(fields: StandardFields, baseVersion: number, identities: unknown): Promise<StandardLibrarySnapshot> {
  if (process.env.PDC_SCHEDULE_READ_ONLY === '1') return Promise.reject(new Error('Schedule migration is in progress. Please retry shortly.'));
  if (process.env.PDC_DATABASE_ID) return import('./unified-database-store').then(async store => {
    try {
      const [{readOnepageProjectMeta},{invalidateStandardScheduleCaches}]=await Promise.all([import('./sheets'),import('./schedule-generate')]);
      const saved = await store.saveUnifiedLibrary(fields, baseVersion, identities, await readOnepageProjectMeta());
      invalidateStandardScheduleCaches(); invalidateScheduleDashboard(); return saved;
    }
    catch (error) { if (error instanceof store.DatabaseVersionConflict) throw new StandardLibraryConflict(error.message); throw error; }
  });
  const result = pending.then(async () => {
    const sheets = sheetApi();
    const { snapshot, properties } = await load(sheets);
    if (snapshot.version !== baseVersion) throw new StandardLibraryConflict("A newer field library is available. Reload it before saving.");
    const nextVersion = baseVersion + 1;
    const catalog = updateStandardCatalog(snapshot.catalog, fields, identities);
    let sheetId = properties.find(sheet => sheet.title === TITLE)?.sheetId;
    const requests: sheets_v4.Schema$Request[] = [];
    if (sheetId === undefined || sheetId === null) {
      sheetId = 987655000;
      const used = new Set(properties.map(sheet => sheet.sheetId));
      while (used.has(sheetId)) sheetId++;
      requests.push({ addSheet: { properties: { sheetId, title: TITLE, gridProperties: { rowCount: 100, columnCount: 4 } } } });
    }
    if ((properties.find(sheet => sheet.title === TITLE)?.gridProperties?.columnCount ?? 4) < 4) requests.push({ appendDimension: { sheetId, dimension: "COLUMNS", length: 1 } });
    const rows = [HEADERS, ...STANDARD_CATEGORIES.map(category => [category, JSON.stringify(fields[category]), nextVersion, JSON.stringify({ version: nextVersion, entries: catalog[category] })])];
    requests.push({ updateCells: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 4 },
      fields: "userEnteredValue",
      rows: rows.map(row => ({ values: row.map(value => ({ userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: value } })) })),
    } });
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: spreadsheetId(), requestBody: { requests } });
    cache.invalidate();
    invalidateScheduleDashboard();
    return { fields, catalog, version: nextVersion };
  });
  pending = result.catch(() => {});
  return result;
}
