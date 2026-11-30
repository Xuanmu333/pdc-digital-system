import "server-only";

import { google, type sheets_v4 } from "googleapis";
import { RESOURCE_ARCHIVED_PROJECT, RESOURCE_GROUPS, isValidPeriod, resourceEntriesInOrder, type AllocationRecord, type ArchivedResourceProject, type CapacityRecord, type ResourceData, type ResourceGroupId, type ResourceProjectRow } from "@/lib/resource-model";
import { createReadCache } from "@/lib/read-cache";
import { normalizedResourceEnabled, readResourceDatabase, writeResourceDatabase } from "@/lib/resource-database-store";
import { resourceDatabaseView } from "@/lib/resource-database-model";

const HEADERS = ["Period", "Function", "Current Headcount", "Project", "Allocated FTE", "Archived", "Source"];
const REQUEST_OPTIONS = { timeout: 12_000, retry: false } as const;
let client: sheets_v4.Sheets | null = null;

function sheets() {
  if (!client) client = google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) });
  return client;
}

function spreadsheetId() {
  const id = process.env.RESOURCE_SPREADSHEET_ID;
  if (!id) throw new Error("RESOURCE_SPREADSHEET_ID is not configured");
  return id;
}

function sheetTitle(groupId: ResourceGroupId) {
  return RESOURCE_GROUPS.find((group) => group.id === groupId)!.label;
}

function sheetRange(groupId: ResourceGroupId) {
  return `'${sheetTitle(groupId).replaceAll("'", "''")}'!A:G`;
}

function sourceCell(item: AllocationRecord | ResourceProjectRow) {
  return item.project === RESOURCE_ARCHIVED_PROJECT ? "" : item.source === "other" ? "Other" : "Roadmap";
}

function archiveKey(functionName: string, project: string) {
  return `${functionName}\u0000${project}`;
}

function archivedKeys(rows: string[][]) {
  return new Set(rows.slice(1).filter((row) => row[1] && row[3]?.trim() && row[5] === "TRUE").map((row) => archiveKey(row[1], row[3].trim())));
}

async function ensureRowCapacity(title: string, needed: number) {
  const response = await sheets().spreadsheets.get({
    spreadsheetId: spreadsheetId(), fields: "sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))",
  }, REQUEST_OPTIONS);
  const properties = response.data.sheets?.find((sheet) => sheet.properties?.title === title)?.properties;
  if (!properties?.sheetId && properties?.sheetId !== 0) throw new Error(`Resource sheet ${title} was not found`);
  const rowCount = Math.max(properties.gridProperties?.rowCount ?? 0, needed);
  const columnCount = Math.max(properties.gridProperties?.columnCount ?? 0, HEADERS.length);
  if (rowCount === properties.gridProperties?.rowCount && columnCount === properties.gridProperties?.columnCount) return;
  await sheets().spreadsheets.batchUpdate({
    spreadsheetId: spreadsheetId(),
    requestBody: { requests: [{ updateSheetProperties: {
      properties: { sheetId: properties.sheetId, gridProperties: { rowCount, columnCount } },
      fields: "gridProperties.rowCount,gridProperties.columnCount",
    } }] },
  }, REQUEST_OPTIONS);
}

async function readRaw(): Promise<Map<ResourceGroupId, string[][]>> {
  const response = await sheets().spreadsheets.values.batchGet({
    spreadsheetId: spreadsheetId(),
    ranges: RESOURCE_GROUPS.map((group) => sheetRange(group.id)),
  }, REQUEST_OPTIONS);
  return new Map(RESOURCE_GROUPS.map((group, index) => [group.id, (response.data.valueRanges?.[index]?.values ?? []) as string[][]]));
}

async function loadResourceData(): Promise<Pick<ResourceData, "capacities" | "allocations" | "projectRows" | "archivedProjects">> {
  if (normalizedResourceEnabled()) return resourceDatabaseView((await readResourceDatabase(sheets(), spreadsheetId())).data);
  const raw = await readRaw();
  const capacities: CapacityRecord[] = [];
  const allocations: AllocationRecord[] = [];
  const projectRows: ResourceProjectRow[] = [];
  const archivedProjects: ArchivedResourceProject[] = [];
  for (const group of RESOURCE_GROUPS) {
    const rows = raw.get(group.id) ?? [];
    const currentCadenceRows = [rows[0] ?? HEADERS, ...rows.slice(1).filter((row) => isValidPeriod(row[0] ?? "", group.cadence))];
    const archived = archivedKeys(currentCadenceRows);
    for (const key of archived) {
      const [functionName, project] = key.split("\u0000");
      archivedProjects.push({ group: group.id, function: functionName, project });
    }
    for (const [order, row] of currentCadenceRows.slice(1).entries()) {
      const [period, functionName, headcountText, project, fteText, , sourceText] = row;
      if (!period || !group.functions.some((name) => name === functionName)) continue;
      if (headcountText !== undefined && headcountText !== "") {
        const headcount = Number(headcountText);
        if (Number.isFinite(headcount) && headcount >= 0) capacities.push({ group: group.id, period, function: functionName, headcount });
      }
      if (project?.trim()) {
        const source = sourceText === "Other" ? "other" : sourceText === "Roadmap" ? "roadmap" : undefined;
        if (fteText === undefined || fteText === "") projectRows.push({ group: group.id, period, function: functionName, project: project.trim(), source, order });
        else {
          const fte = Number(fteText);
          if (Number.isFinite(fte) && fte >= 0) allocations.push({ group: group.id, period, function: functionName, project: project.trim(), fte, source, order });
        }
      }
    }
  }
  return { capacities, allocations, projectRows, archivedProjects };
}

const resourceReadCache = createReadCache(30_000, loadResourceData, 5_000);
export function invalidateResourceProjectNames() { resourceReadCache.invalidate(); }

export function readResourceData(force = false): Promise<Pick<ResourceData, "capacities" | "allocations" | "projectRows" | "archivedProjects">> {
  if (!process.env.RESOURCE_SPREADSHEET_ID) return Promise.resolve({ capacities: [], allocations: [], projectRows: [], archivedProjects: [] });
  if (force) resourceReadCache.invalidate();
  return resourceReadCache.get();
}

export async function saveResourcePeriod(groupId: ResourceGroupId, period: string, capacities: CapacityRecord[], allocations: AllocationRecord[]) {
  if (process.env.RESOURCE_READ_ONLY === '1') throw new Error('Resource 正在维护，请稍后重试。');
  if (normalizedResourceEnabled()) {
    await writeResourceDatabase(sheets(), spreadsheetId(), { scope: 'period', group: groupId, period, capacities, allocations });
    resourceReadCache.invalidate();
    return;
  }
  const raw = await readRaw();
  const title = sheetTitle(groupId);
  const previous = raw.get(groupId) ?? [];
  const cadence = RESOURCE_GROUPS.find((group) => group.id === groupId)!.cadence;
  const archived = archivedKeys([previous[0] ?? HEADERS, ...previous.slice(1).filter((row) => isValidPeriod(row[0] ?? "", cadence))]);
  const allocated = new Set(allocations.map((item) => archiveKey(item.function, item.project)));
  const unchanged = previous.slice(1).filter((row) => row[0] !== period || (row[3]?.trim() && !row[4]?.trim() && !allocated.has(archiveKey(row[1], row[3].trim())))).map((row) => Array.from({ length: 7 }, (_, index) => row[index] ?? ""));
  const next = [
    HEADERS,
    ...unchanged,
    ...capacities.map((item) => [item.period, item.function, String(item.headcount), "", "", "", ""]),
    ...allocations.map((item) => [item.period, item.function, "", item.project, String(item.fte), archived.has(archiveKey(item.function, item.project)) ? "TRUE" : "", sourceCell(item)]),
  ];
  const height = Math.max(previous.length, next.length);
  while (next.length < height) next.push(["", "", "", "", "", "", ""]);
  await ensureRowCapacity(title, height);
  await sheets().spreadsheets.values.update({
    spreadsheetId: spreadsheetId(),
    range: `'${title.replaceAll("'", "''")}'!A1:G${height}`,
    valueInputOption: "RAW",
    requestBody: { values: next },
  }, REQUEST_OPTIONS);
  resourceReadCache.invalidate();
}

export async function saveResourceYear(groupId: ResourceGroupId, year: number, capacities: CapacityRecord[], allocations: AllocationRecord[], projectRows: ResourceProjectRow[], archiveChanges: Array<{ function: string; project: string; archived: boolean }> = []) {
  if (process.env.RESOURCE_READ_ONLY === '1') throw new Error('Resource 正在维护，请稍后重试。');
  if (normalizedResourceEnabled()) {
    await writeResourceDatabase(sheets(), spreadsheetId(), { scope: 'year', group: groupId, year, capacities, allocations, projectRows, archiveChanges });
    resourceReadCache.invalidate();
    return;
  }
  const raw = await readRaw();
  const title = sheetTitle(groupId);
  const previous = raw.get(groupId) ?? [];
  const cadence = RESOURCE_GROUPS.find((group) => group.id === groupId)!.cadence;
  const archived = archivedKeys([previous[0] ?? HEADERS, ...previous.slice(1).filter((row) => isValidPeriod(row[0] ?? "", cadence))]);
  for (const change of archiveChanges) {
    const key = archiveKey(change.function, change.project);
    if (change.archived) archived.add(key);
    else archived.delete(key);
  }
  const unchanged = previous.slice(1).filter((row) => !(row[0]?.startsWith(`${year}-`) && isValidPeriod(row[0], cadence))).map((row) =>
    isValidPeriod(row[0] ?? "", cadence) ? [
      ...Array.from({ length: 5 }, (_, index) => row[index] ?? ""),
      row[3]?.trim() && archived.has(archiveKey(row[1], row[3].trim())) ? "TRUE" : "",
      row[6] ?? "",
    ] : Array.from({ length: 7 }, (_, index) => row[index] ?? ""),
  );
  const next = [
    HEADERS,
    ...unchanged,
    ...capacities.map((item) => [item.period, item.function, String(item.headcount), "", "", "", ""]),
    ...resourceEntriesInOrder(allocations, projectRows).map((item) => [item.period, item.function, "", item.project, "fte" in item ? String(item.fte) : "", archived.has(archiveKey(item.function, item.project)) ? "TRUE" : "", sourceCell(item)]),
  ];
  const height = Math.max(previous.length, next.length);
  while (next.length < height) next.push(["", "", "", "", "", "", ""]);
  await ensureRowCapacity(title, height);
  await sheets().spreadsheets.values.update({
    spreadsheetId: spreadsheetId(),
    range: `'${title.replaceAll("'", "''")}'!A1:G${height}`,
    valueInputOption: "RAW",
    requestBody: { values: next },
  }, REQUEST_OPTIONS);
  resourceReadCache.invalidate();
}
