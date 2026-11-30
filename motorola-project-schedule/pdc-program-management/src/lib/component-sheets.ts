import { google, type sheets_v4 } from "googleapis";
import { normalizeCardOrder } from "@/lib/component-card-order";
import { normalizedDetailPage, legacyDetailPage } from "./component-detail-page";
import { COMPONENT_SYSTEM_COLUMNS, componentFields, componentTableView, type ComponentDatabase, type ComponentRecord } from "@/lib/component-database-model";
import { normalizedComponentsEnabled, readComponentDatabase, mutateComponentDatabase, changeComponentRecords, invalidateComponentDatabase } from "@/lib/component-database-store";
import {
  COMPONENT_OVERVIEW_SHEETS,
  COMPONENT_SHEETS,
  componentAggregationFields,
  componentExclusions,
  normalizeStandardValueColors,
  type ComponentAggregationConfig,
  type ComponentOverviewConfig,
  type ComponentOverviewData,
  type ComponentOverviewKpiRule,
  type ComponentSheetTitle,
  type ComponentTableData,
} from "@/lib/component-standard";

const SETTINGS_SHEET = "Component Settings";
const SETTINGS_HEADERS = ["Sheet", "Group By", "Card Fields", "Group Name", "Category By", "Detail Group By", "Detail Metric", "Detail Metric Field", "Overview Card Fields", "Overview KPI Rules", "Overview Card Title Fields", "Overview Default Projects", "Overview Default Filters", "Card Order"];
const OVERVIEW_SETTINGS_KEY = "Component Standard Overview";
const SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];
const READ_CACHE_TTL_MS = 60_000;
const GOOGLE_SHEETS_REQUEST_OPTIONS = { timeout: 12_000, retry: false } as const;

let client: sheets_v4.Sheets | null = null;
const readCache = new Map<ComponentSheetTitle, { at: number; data: ComponentTableData }>();
const readRequests = new Map<ComponentSheetTitle, Promise<ComponentTableData>>();
let overviewCache: { at: number; data: ComponentOverviewData } | null = null;
export function invalidateComponentProjectNames() { readCache.clear(); overviewCache = null; invalidateComponentDatabase(); }
let overviewRequest: Promise<ComponentOverviewData> | null = null;
let overviewSettingsRow: number | null = null;
let settingsSheetKnown = false;

function getSheets(): sheets_v4.Sheets {
  if (!client) {
    const auth = new google.auth.GoogleAuth({ scopes: SCOPES });
    client = google.sheets({ version: "v4", auth });
  }
  return client;
}

function spreadsheetId(): string {
  const value = process.env.COMPONENT_SPREADSHEET_ID;
  if (!value) throw new Error("COMPONENT_SPREADSHEET_ID 未配置");
  return value;
}

function quoteSheet(title: string): string {
  return `'${title.replaceAll("'", "''")}'`;
}

function columnName(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

function trimTable(values: unknown[][]): { headers: string[]; rows: string[][] } {
  const normalized = values.map((row) => row.map((value) => String(value ?? "")));
  while (normalized.length > 0 && normalized.at(-1)?.every((value) => !value.trim())) normalized.pop();
  const width = Math.max(0, ...normalized.map((row) => row.length));
  let lastColumn = width - 1;
  while (lastColumn >= 0 && normalized.every((row) => !String(row[lastColumn] ?? "").trim())) lastColumn -= 1;
  if (lastColumn < 0) return { headers: [], rows: [] };
  const headers = Array.from({ length: lastColumn + 1 }, (_, index) => normalized[0]?.[index]?.trim() ?? "");
  const rows = normalized.slice(1).map((row) => headers.map((_, index) => row[index] ?? ""));
  return { headers, rows };
}

function parseList(value: unknown): string[] {
  try {
    const parsed = JSON.parse(String(value ?? "[]"));
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function emptyOverviewConfig(): ComponentOverviewConfig {
  return { cardFields: {}, cardTitleFields: {}, defaultFilters: { designTeams: [], productFamilies: [], launchYears: [] }, defaultProjects: [], kpiRules: [] };
}

function readOverviewConfig(values: unknown[][], tables: ComponentOverviewData["tables"]): ComponentOverviewConfig {
  const rowIndex = values.findIndex((item) => String(item[0] ?? "") === OVERVIEW_SETTINGS_KEY);
  overviewSettingsRow = rowIndex >= 0 ? rowIndex + 2 : null;
  if (rowIndex < 0) return emptyOverviewConfig();
  const row = values[rowIndex];
  try {
    const parsedFields = JSON.parse(String(row[8] ?? "{}")) as Record<string, unknown>;
    const cardFields = Object.fromEntries(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
      const headers = new Set(tables.find((table) => table.sheet === title)?.headers ?? []);
      const fields = Array.isArray(parsedFields[title]) ? parsedFields[title] : [];
      return [title, [...new Set(fields.filter((field): field is string => typeof field === "string" && headers.has(field)))]];
    })) as ComponentOverviewConfig["cardFields"];
    const parsedRules = JSON.parse(String(row[9] ?? "[]"));
    const allowedSheets = new Set<string>(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => title));
    const kpiRules = Array.isArray(parsedRules) ? parsedRules.filter((rule): rule is ComponentOverviewKpiRule => (
      Boolean(rule) && typeof rule === "object" && allowedSheets.has(String(rule.sheet))
      && typeof rule.column === "string" && typeof rule.value === "string"
    )) : [];
    const parsedTitleFields = JSON.parse(String(row[10] ?? "{}")) as Record<string, unknown>;
    const cardTitleFields = Object.fromEntries(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => [
      title,
      typeof parsedTitleFields[title] === "string" ? parsedTitleFields[title] : "",
    ])) as ComponentOverviewConfig["cardTitleFields"];
    const defaultProjects = parseList(row[11]);
    const parsedDefaultFilters = JSON.parse(String(row[12] ?? "{}")) as Record<string, unknown>;
    const defaultFilters = {
      designTeams: Array.isArray(parsedDefaultFilters.designTeams) ? parsedDefaultFilters.designTeams.filter((value): value is string => typeof value === "string") : [],
      productFamilies: Array.isArray(parsedDefaultFilters.productFamilies) ? parsedDefaultFilters.productFamilies.filter((value): value is string => typeof value === "string") : [],
      launchYears: Array.isArray(parsedDefaultFilters.launchYears) ? parsedDefaultFilters.launchYears.filter((value): value is string => typeof value === "string") : [],
    };
    let standardValueColors = {};
    try { standardValueColors = normalizeStandardValueColors(JSON.parse(String(row[14] ?? "{}"))); } catch { /* Older settings have no badge colors. */ }
    return { cardFields, cardTitleFields, defaultFilters, defaultProjects, kpiRules, standardValueColors };
  } catch {
    return emptyOverviewConfig();
  }
}

function emptyConfig(): ComponentAggregationConfig {
  return { groupName: "", groupBy: [], categoryBy: [], cardFields: [], detailGroupBy: [], detailMetric: "count", detailMetricField: "" };
}

function parseCategoryBy(value: unknown): string[] {
  const parsed = parseList(value);
  if (parsed.length > 0 || String(value ?? "").trim().startsWith("[")) return parsed.slice(0, 3);
  const legacyValue = String(value ?? "").trim();
  return legacyValue ? [legacyValue] : [];
}

function readableSheetsError(error: unknown): Error {
  const source = error as { code?: number | string; message?: string };
  const message = source?.message ?? String(error);
  if (source?.code === 429 || message.includes("Quota exceeded")) {
    return new Error("Google Sheets 读取频率已达到上限,请稍后重试");
  }
  if (source?.code === "ETIMEDOUT" || message.toLowerCase().includes("timeout")) {
    return new Error("Google Sheets 响应超时,请稍后重试");
  }
  return error instanceof Error ? error : new Error(message);
}

function readConfig(title: ComponentSheetTitle, values: unknown[][], headers: string[]): ComponentAggregationConfig {
  const row = values.find((item) => String(item[0] ?? "") === title);
  let cardOrder = {};
  const exclusions = componentExclusions(JSON.parse(String(row?.[15] || "[]")), headers);
  try { cardOrder = normalizeCardOrder(JSON.parse(String(row?.[13] ?? "{}"))); } catch { /* Older settings have no card order. */ }
  return row
    ? {
      groupName: String(row[3] ?? ""),
      groupBy: componentAggregationFields(parseList(row[1]), headers),
      categoryBy: componentAggregationFields(parseCategoryBy(row[4]), headers),
      cardFields: parseList(row[2]).filter((field) => headers.includes(field)),
      detailGroupBy: parseList(row[5]).filter((field) => headers.includes(field)),
      detailMetric: (["distinct", "average", "sum"].includes(String(row[6] ?? "")) ? String(row[6]) : "count") as ComponentAggregationConfig["detailMetric"],
      detailMetricField: String(row[7] ?? ""),
      cardOrder,
      exclusions,
    }
    : emptyConfig();
}

async function ensureSettingsSheet(): Promise<void> {
  if (settingsSheetKnown) return;
  const sheets = getSheets();
  const id = spreadsheetId();
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId: id,
    fields: "sheets.properties.title",
  });
  if (!metadata.data.sheets?.some((sheet) => sheet.properties?.title === SETTINGS_SHEET)) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: id,
      requestBody: { requests: [{ addSheet: { properties: { title: SETTINGS_SHEET, hidden: true } } }] },
    });
  }
  await sheets.spreadsheets.values.update({
    spreadsheetId: id,
    range: `${quoteSheet(SETTINGS_SHEET)}!A1:N1`,
    valueInputOption: "RAW",
    requestBody: { values: [SETTINGS_HEADERS] },
  });
  settingsSheetKnown = true;
}

export async function readComponentOverview(force = false): Promise<ComponentOverviewData> {
  if (normalizedComponentsEnabled()) {
    const db = await readComponentDatabase(getSheets(), spreadsheetId(), force);
    const tables = COMPONENT_OVERVIEW_SHEETS.map(({ title }) => ({ sheet: title, ...componentTableView(db, title) }));
    return { tables, config: readOverviewConfig(databaseSettings(db), tables), revision: db.revision };
  }
  if (!force && overviewCache && Date.now() - overviewCache.at < READ_CACHE_TTL_MS) return overviewCache.data;
  if (!force && overviewRequest) return overviewRequest;

  const load = async (includeSettings: boolean) => {
    const ranges = COMPONENT_OVERVIEW_SHEETS.map(({ title }) => `${quoteSheet(title)}!A:ZZ`);
    if (includeSettings) ranges.push(`${quoteSheet(SETTINGS_SHEET)}!A2:O100`);
    const response = await getSheets().spreadsheets.values.batchGet({
      spreadsheetId: spreadsheetId(),
      ranges,
      valueRenderOption: "FORMATTED_VALUE",
    }, GOOGLE_SHEETS_REQUEST_OPTIONS);
    const valueRanges = response.data.valueRanges ?? [];
    const tables = COMPONENT_OVERVIEW_SHEETS.map(({ title }, index) => ({
      sheet: title,
      ...trimTable(valueRanges[index]?.values ?? []),
    }));
    return {
      tables,
      config: includeSettings ? readOverviewConfig(valueRanges[COMPONENT_OVERVIEW_SHEETS.length]?.values ?? [], tables) : emptyOverviewConfig(),
    } satisfies ComponentOverviewData;
  };

  const request = (async () => {
    try {
      const data = await load(true);
      settingsSheetKnown = true;
      overviewCache = { at: Date.now(), data };
      return data;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("Unable to parse range") && message.includes(SETTINGS_SHEET)) {
        const data = await load(false);
        overviewCache = { at: Date.now(), data };
        return data;
      }
      if (!force && overviewCache) return overviewCache.data;
      throw readableSheetsError(error);
    }
  })().finally(() => { overviewRequest = null; });
  if (!force) overviewRequest = request;
  return request;
}

export async function saveComponentOverviewConfig(config: ComponentOverviewConfig, revision?: string): Promise<string | void> {
  if (process.env.PDC_DATABASE_ID) await (await import('./project-rename-store')).assertProjectWritesAvailable();
  if (process.env.COMPONENT_READ_ONLY === '1') throw new Error('Components 数据迁移中，请稍后再保存');
  if (normalizedComponentsEnabled()) return mutateComponentDatabase(getSheets(), spreadsheetId(), revision, db => {
    const row = settingsRecord(db, OVERVIEW_SETTINGS_KEY);
    Object.assign(row, { overview_card_fields: JSON.stringify(config.cardFields), overview_kpi_rules: JSON.stringify(config.kpiRules), overview_card_title_fields: JSON.stringify(config.cardTitleFields), overview_default_projects: JSON.stringify(config.defaultProjects), overview_default_filters: JSON.stringify(config.defaultFilters), overview_standard_value_colors: JSON.stringify(normalizeStandardValueColors(config.standardValueColors)) });
  });
  await ensureSettingsSheet();
  const sheets = getSheets();
  const id = spreadsheetId();
  const values = [[OVERVIEW_SETTINGS_KEY, "", "", "", "", "", "", "", JSON.stringify(config.cardFields), JSON.stringify(config.kpiRules), JSON.stringify(config.cardTitleFields), JSON.stringify(config.defaultProjects), JSON.stringify(config.defaultFilters)]];
  const colors = JSON.stringify(normalizeStandardValueColors(config.standardValueColors));
  await sheets.spreadsheets.values.update({
    spreadsheetId: id, range: `${quoteSheet(SETTINGS_SHEET)}!O1`,
    valueInputOption: "RAW", requestBody: { values: [["Overview Standard Value Colors"]] },
  });
  if (overviewSettingsRow !== null) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: id,
      requestBody: { valueInputOption: "RAW", data: [
        { range: `${quoteSheet(SETTINGS_SHEET)}!A${overviewSettingsRow}:M${overviewSettingsRow}`, values },
        { range: `${quoteSheet(SETTINGS_SHEET)}!O${overviewSettingsRow}`, values: [[colors]] },
      ] },
    });
  } else {
    const response = await sheets.spreadsheets.values.append({
      spreadsheetId: id,
      range: `${quoteSheet(SETTINGS_SHEET)}!A:O`,
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [[...values[0], "", colors]] },
    });
    const updatedRange = response.data.updates?.updatedRange ?? "";
    const rowMatch = updatedRange.match(/![A-Z]+(\d+):/);
    overviewSettingsRow = rowMatch ? Number(rowMatch[1]) : null;
  }
  overviewCache = null;
}

export async function readComponentDetailPage(title: ComponentSheetTitle, offset:number, filters:Record<string,string>) {
  const api = getSheets().spreadsheets, id = spreadsheetId(), normalized = normalizedComponentsEnabled();
  const read = async (ranges:string[]) => {
    const response = await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:normalized ? 'UNFORMATTED_VALUE' : 'FORMATTED_VALUE'},GOOGLE_SHEETS_REQUEST_OPTIONS);
    return (response.data.valueRanges ?? []).map(range=>range.values ?? []);
  };
  const page = normalized ? await normalizedDetailPage(title,offset,filters,read) : await (async () => {
    const meta = await api.get({spreadsheetId:id,fields:'sheets.properties(title,gridProperties(rowCount))'},GOOGLE_SHEETS_REQUEST_OPTIONS);
    const tabs = meta.data.sheets?.map(s=>s.properties) ?? [];
    const [page, settings] = await Promise.all([
      legacyDetailPage(title,offset,filters,tabs.find(p=>p?.title===title)?.gridProperties?.rowCount ?? 0,read),
      tabs.some(p=>p?.title===SETTINGS_SHEET) ? read([quoteSheet(SETTINGS_SHEET)+'!A2:P100']) : [],
    ]);
    return {...page,settings:settings[0] ?? []};
  })();
  const {settings,...data} = page;
  return {sheet:title, ...data, config:readConfig(title,settings,data.headers)};
}

export async function readComponentTable(title: ComponentSheetTitle, force = false): Promise<ComponentTableData> {
  if (!COMPONENT_SHEETS.some((sheet) => sheet.title === title)) throw new Error("不支持的 Component 表");
  if (normalizedComponentsEnabled()) {
    const db = await readComponentDatabase(getSheets(), spreadsheetId(), force), table = componentTableView(db, title);
    return { sheet: title, ...table, config: readConfig(title, databaseSettings(db), table.headers), revision: db.revision };
  }
  const cached = readCache.get(title);
  if (!force && cached && Date.now() - cached.at < READ_CACHE_TTL_MS) return cached.data;
  const pending = !force ? readRequests.get(title) : undefined;
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await getSheets().spreadsheets.values.batchGet({
        spreadsheetId: spreadsheetId(),
        ranges: [`${quoteSheet(title)}!A:ZZ`, `${quoteSheet(SETTINGS_SHEET)}!A2:P100`],
        valueRenderOption: "FORMATTED_VALUE",
      }, GOOGLE_SHEETS_REQUEST_OPTIONS);
      const table = trimTable(response.data.valueRanges?.[0]?.values ?? []);
      const data = { sheet: title, ...table, config: readConfig(title, response.data.valueRanges?.[1]?.values ?? [], table.headers) };
      readCache.set(title, { at: Date.now(), data });
      return data;
    } catch (error) {
      if (!force && cached) return cached.data;
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("Unable to parse range") && message.includes(SETTINGS_SHEET)) {
        const response = await getSheets().spreadsheets.values.get({
          spreadsheetId: spreadsheetId(),
          range: `${quoteSheet(title)}!A:ZZ`,
          valueRenderOption: "FORMATTED_VALUE",
        }, GOOGLE_SHEETS_REQUEST_OPTIONS);
        const table = trimTable(response.data.values ?? []);
        const data = { sheet: title, ...table, config: emptyConfig() };
        readCache.set(title, { at: Date.now(), data });
        return data;
      }
      throw readableSheetsError(error);
    }
  })().finally(() => readRequests.delete(title));
  if (!force) readRequests.set(title, request);
  return request;
}

export interface ComponentTableSave {
  revision?: string;
  cells: Array<{ row: number; column: number; value: string }>;
  rowsToAppend?: string[][];
  columnLayout?: Array<{ source: number | null; header: string }>;
  config?: ComponentAggregationConfig;
}

export async function saveComponentTable(title: ComponentSheetTitle, input: ComponentTableSave, currentData?: ComponentTableData): Promise<void> {
  if (process.env.PDC_DATABASE_ID) await (await import('./project-rename-store')).assertProjectWritesAvailable();
  if (process.env.COMPONENT_READ_ONLY === '1') throw new Error('Components 数据迁移中，请稍后再保存');
  if (normalizedComponentsEnabled()) {
    await mutateComponentDatabase(getSheets(), spreadsheetId(), input.revision, async db => {
      const hasDataChanges = input.cells.length > 0 || Boolean(input.rowsToAppend?.length);
      const roadmap = hasDataChanges && process.env.ROADMAP_SPREADSHEET_ID
        ? (await (await import('./roadmap-database-store')).readRoadmapDatabase(getSheets(), process.env.ROADMAP_SPREADSHEET_ID, 'Roadmap')).data?.projects ?? [] : [];
      const table = hasDataChanges || input.columnLayout ? changeComponentRecords(db, title, input, roadmap) : { headers: componentFields(db, title).map(field => field.display_name) };
      if (input.config) {
        const row = settingsRecord(db, title), fields = (values: string[]) => componentAggregationFields(values, table.headers);
        if (input.config.exclusions !== undefined) row.excluded_values_json = JSON.stringify(componentExclusions(input.config.exclusions, table.headers));
        Object.assign(row, { group_by: JSON.stringify(fields(input.config.groupBy)), card_fields: JSON.stringify(fields(input.config.cardFields)), group_name: '', category_by: JSON.stringify(fields(input.config.categoryBy)), detail_group_by: JSON.stringify(fields(input.config.detailGroupBy)), detail_metric: input.config.detailMetric, detail_metric_field: input.config.detailMetricField, card_order: JSON.stringify(normalizeCardOrder(input.config.cardOrder ?? readConfig(title, databaseSettings(db), table.headers).cardOrder)) });
      }
    });
    return;
  }
  const sheets = getSheets();
  const id = spreadsheetId();
  const current = currentData ?? await readComponentTable(title, true);
  const updates: sheets_v4.Schema$ValueRange[] = [];

  if (input.columnLayout) {
    const metadata = await sheets.spreadsheets.get({
      spreadsheetId: id,
      fields: "sheets.properties(sheetId,title)",
    });
    const sheetId = metadata.data.sheets?.find((sheet) => sheet.properties?.title === title)?.properties?.sheetId;
    if (sheetId === undefined || sheetId === null) throw new Error("找不到 Component 工作表");

    const sources = input.columnLayout.flatMap((column) => column.source === null ? [] : [column.source]);
    if (sources.some((source) => !Number.isInteger(source) || source < 0 || source >= current.headers.length)) {
      throw new Error("列顺序包含无效位置");
    }
    if (new Set(sources).size !== sources.length) throw new Error("列顺序包含重复列");
    if (input.columnLayout.some((column) => !column.header.trim())) throw new Error("表头不能为空");

    const currentOrder = Array.from({ length: current.headers.length }, (_, index) => index);
    const requests: sheets_v4.Schema$Request[] = [];
    sources.forEach((source, targetIndex) => {
      const sourceIndex = currentOrder.indexOf(source);
      if (sourceIndex === targetIndex) return;
      requests.push({
        moveDimension: {
          source: { sheetId, dimension: "COLUMNS", startIndex: sourceIndex, endIndex: sourceIndex + 1 },
          destinationIndex: sourceIndex < targetIndex ? targetIndex + 1 : targetIndex,
        },
      });
      const [moved] = currentOrder.splice(sourceIndex, 1);
      currentOrder.splice(targetIndex, 0, moved);
    });
    if (sources.length < currentOrder.length) {
      requests.push({
        deleteDimension: {
          range: { sheetId, dimension: "COLUMNS", startIndex: sources.length, endIndex: currentOrder.length },
        },
      });
    }
    input.columnLayout.forEach((column, targetIndex) => {
      if (column.source !== null) return;
      requests.push({
        insertDimension: {
          range: { sheetId, dimension: "COLUMNS", startIndex: targetIndex, endIndex: targetIndex + 1 },
          inheritFromBefore: targetIndex > 0,
        },
      });
    });
    if (requests.length > 0) {
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } });
    }
    input.columnLayout.forEach((column, index) => {
      updates.push({ range: `${quoteSheet(title)}!${columnName(index)}1`, values: [[column.header.trim()]] });
    });
  }

  for (const cell of input.cells) {
    if (!Number.isInteger(cell.row) || cell.row < 0 || !Number.isInteger(cell.column) || cell.column < 0) {
      throw new Error("无效的单元格位置");
    }
    updates.push({
      range: `${quoteSheet(title)}!${columnName(cell.column)}${cell.row + 2}`,
      values: [[cell.value]],
    });
  }

  if (input.rowsToAppend?.length) {
    const columnCount = input.columnLayout?.length ?? current.headers.length;
    if (columnCount < 1) throw new Error("CSV 导入前需要至少一个 Details 表头");
    const rows = input.rowsToAppend
      .filter((row) => row.some((value) => value.trim()))
      .map((row) => Array.from({ length: columnCount }, (_, column) => row[column] ?? ""));
    if (rows.length > 0) {
      const lastChangedRow = input.cells.reduce((maximum, cell) => Math.max(maximum, cell.row), -1);
      const firstRow = Math.max(current.rows.length, lastChangedRow + 1) + 2;
      const lastRow = firstRow + rows.length - 1;
      updates.push({
        range: `${quoteSheet(title)}!A${firstRow}:${columnName(columnCount - 1)}${lastRow}`,
        values: rows,
      });
    }
  }

  if (updates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: id,
      requestBody: { valueInputOption: "USER_ENTERED", data: updates },
    });
  }

  if (input.config) {
    await ensureSettingsSheet();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: id,
      range: `${quoteSheet(SETTINGS_SHEET)}!A2:H100`,
    });
    const rows = response.data.values ?? [];
    const index = rows.findIndex((row) => String(row[0] ?? "") === title);
    const headers = input.columnLayout?.map(column => column.header) ?? current.headers;
    const fields = (values: string[]) => componentAggregationFields(values, headers);
    const values = [[title, JSON.stringify(fields(input.config.groupBy)), JSON.stringify(fields(input.config.cardFields)), "", JSON.stringify(fields(input.config.categoryBy)), JSON.stringify(fields(input.config.detailGroupBy)), input.config.detailMetric, input.config.detailMetricField]];
    const cardOrder = JSON.stringify(normalizeCardOrder(input.config.cardOrder ?? current.config.cardOrder));
    const exclusions = input.config.exclusions === undefined ? undefined : JSON.stringify(componentExclusions(input.config.exclusions, headers));
    if (index >= 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: id,
        requestBody: { valueInputOption: "RAW", data: [
          { range: `${quoteSheet(SETTINGS_SHEET)}!A${index + 2}:H${index + 2}`, values },
          { range: `${quoteSheet(SETTINGS_SHEET)}!N${index + 2}`, values: [[cardOrder]] },
          ...(exclusions === undefined ? [] : [
            { range: `${quoteSheet(SETTINGS_SHEET)}!P1`, values: [["Excluded Values JSON"]] },
            { range: `${quoteSheet(SETTINGS_SHEET)}!P${index + 2}`, values: [[exclusions]] },
          ]),
        ] },
      });
    } else {
      if (exclusions !== undefined) await sheets.spreadsheets.values.update({spreadsheetId:id, range:`${quoteSheet(SETTINGS_SHEET)}!P1`, valueInputOption:"RAW", requestBody:{values:[["Excluded Values JSON"]]}});
      await sheets.spreadsheets.values.append({
        spreadsheetId: id,
        range: `${quoteSheet(SETTINGS_SHEET)}!A:P`,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: [[...values[0], "", "", "", "", "", cardOrder, "", exclusions ?? ""]] },
      });
    }
  }
  readCache.delete(title);
  overviewCache = null;
}

function databaseSettings(db: ComponentDatabase) {
  return db.settings.map(row => COMPONENT_SYSTEM_COLUMNS.component_settings.map(key => row[key] ?? ''));
}
function settingsRecord(db: ComponentDatabase, category: string): ComponentRecord {
  let row = db.settings.find(row => row.category === category);
  if (!row) { row = Object.fromEntries(COMPONENT_SYSTEM_COLUMNS.component_settings.map(key => [key, key === 'category' ? category : ''])); db.settings.push(row); }
  return row;
}
