import { google, type sheets_v4 } from "googleapis";
import { editableThermalField, SURFACES } from "./thermal-mdu30";
import {
  FUNCTION_DATA_DEFAULT_HEADERS,
  functionSheetFromCategory,
  isAudioNumericColumn,
  type FunctionTableData,
} from "@/lib/function-data";
import { isRfNumericColumn, isRfNumericValue } from "@/lib/rf-data-items";
import { NFC_SHAPE_HEADER, nfcChangesError, nfcColumns, nfcNumericField } from "@/lib/ant-nfc";

const BB_SPREADSHEET_ID = "1T809JSILrf-b4KtXMcUSea3blYg8jEC8p4w-LVznYpc";
const ME_SPREADSHEET_ID = "1jwYO11efBYlEf-0GwBN7DKhB39oix4EDcccEms8S1Pg";
const RF_SPREADSHEET_ID = "1sB8PfNHJp7YLhXL4lTkxH1_97_BuiLKDmCgLc6kMu8s";
const ANT_SPREADSHEET_ID = "15WUuX-Fqat0ZgxwtOg8Y3vmqqcnSGfgnV7zZpJojHRs";
const AUDIO_SPREADSHEET_ID = "1xtLRRRMm6ubhtgS7_7EcbH5sIWAdtlCkJ4FsN2kl3vQ";
const SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];
const READ_CACHE_TTL_MS = 60_000;
const REQUEST_OPTIONS = { timeout: 12_000, retry: false } as const;

let client: sheets_v4.Sheets | null = null;
const cache = new Map<string, { at: number; data: FunctionTableData }>();
export function invalidateFunctionProjectNames() { cache.clear(); }
const requests = new Map<string, Promise<FunctionTableData>>();

export function getFunctionSheets(): sheets_v4.Sheets {
  if (!client) {
    const auth = new google.auth.GoogleAuth({ scopes: SCOPES });
    client = google.sheets({ version: "v4", auth });
  }
  return client;
}

const getSheets = getFunctionSheets;

function spreadsheetId(source: string): string {
  const ids: Record<string, string> = {
    bb: process.env.BB_SPREADSHEET_ID || BB_SPREADSHEET_ID,
    me: process.env.ME_SPREADSHEET_ID || ME_SPREADSHEET_ID,
    rf: process.env.RF_SPREADSHEET_ID || RF_SPREADSHEET_ID,
    ant: process.env.ANT_SPREADSHEET_ID || ANT_SPREADSHEET_ID,
    audio: process.env.AUDIO_SPREADSHEET_ID || AUDIO_SPREADSHEET_ID,
  };
  const id = ids[source];
  if (!id) throw new Error("不支持的数据源");
  return id;
}
export { spreadsheetId as functionSpreadsheetId };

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

function trimTable(values: unknown[][]): Omit<FunctionTableData, "sheet"> {
  const normalized = values.map((row) => row.map((value) => String(value ?? "")));
  while (normalized.length > 0 && normalized.at(-1)?.every((value) => !value.trim())) normalized.pop();
  const width = Math.max(0, ...normalized.map((row) => row.length));
  let lastColumn = width - 1;
  while (lastColumn >= 0 && normalized.every((row) => !String(row[lastColumn] ?? "").trim())) lastColumn -= 1;
  if (lastColumn < 0) {
    return { headers: [...FUNCTION_DATA_DEFAULT_HEADERS], rows: [], hasHeaderRow: false };
  }
  const headers = Array.from({ length: lastColumn + 1 }, (_, index) => normalized[0]?.[index]?.trim() || `Column ${index + 1}`);
  const rows = normalized.slice(1).map((row) => headers.map((_, index) => row[index] ?? ""));
  return { headers, rows, hasHeaderRow: true };
}

function readableError(error: unknown): Error {
  const source = error as { code?: number | string; message?: string };
  const message = source?.message ?? String(error);
  if (source?.code === 429 || message.includes("Quota exceeded")) {
    return new Error("Google Sheets 读取频率已达到上限，请稍后重试");
  }
  if (source?.code === "ETIMEDOUT" || message.toLowerCase().includes("timeout")) {
    return new Error("Google Sheets 响应超时，请稍后重试");
  }
  return error instanceof Error ? error : new Error(message);
}

export async function readFunctionTable(source: string, category: string, force = false): Promise<FunctionTableData> {
  const sheet = functionSheetFromCategory(source, category);
  if (!sheet) throw new Error("不支持的 Function 分类");
  const key = `${source}:${category}`;
  const cached = cache.get(key);
  if (!force && cached && Date.now() - cached.at < READ_CACHE_TTL_MS) return cached.data;
  const pending = !force ? requests.get(key) : undefined;
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await getSheets().spreadsheets.values.get({
        spreadsheetId: spreadsheetId(source),
        range: `${quoteSheet(sheet.title)}!A:ZZ`,
        valueRenderOption: "FORMATTED_VALUE",
      }, REQUEST_OPTIONS);
      const data = { sheet: sheet.title, ...trimTable(response.data.values ?? []) };
      cache.set(key, { at: Date.now(), data });
      return data;
    } catch (error) {
      if (!force && cached) return cached.data;
      throw readableError(error);
    }
  })().finally(() => requests.delete(key));
  if (!force) requests.set(key, request);
  return request;
}

export interface FunctionTableSave {
  expectedHeaders?: string[];
  cells: Array<{ row: number; column: number; value: string }>;
  columnLayout?: Array<{ source: number | null; header: string }>;
}

export async function saveFunctionTable(
  source: string,
  category: string,
  input: FunctionTableSave,
  currentData?: FunctionTableData,
): Promise<void> {
  if (process.env.PDC_DATABASE_ID) await (await import('./project-rename-store')).assertProjectWritesAvailable();
  const sheet = functionSheetFromCategory(source, category);
  if (!sheet) throw new Error("不支持的 Function 分类");
  const current = currentData ?? await readFunctionTable(source, category, true);
  const isThermal = source === "bb" && category === "thermal-mdu30";
  if (isThermal) {
    if (input.columnLayout || JSON.stringify(input.expectedHeaders) !== JSON.stringify(current.headers)) throw new Error("Thermal columns changed. Reload before editing.");
    if (input.cells.some(c => c.row >= current.rows.length || !editableThermalField(current.headers[c.column]) || (SURFACES.includes(current.headers[c.column]) && c.value.trim() && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(c.value.trim())))) throw new Error("Only existing readings and notes can be edited. Use a template for a new test.");
  }
  if (source === "ant") {
    if (input.expectedHeaders && JSON.stringify(input.expectedHeaders) !== JSON.stringify(current.headers)) {
      throw new Error("ANT columns changed. Reload before saving; no data was written.");
    }
    const layout = input.columnLayout;
    if (layout?.some(column => column.source === null && column.header === NFC_SHAPE_HEADER)) {
      if (nfcColumns(current.headers).shape >= 0 || layout.length !== current.headers.length + 1 || layout.slice(0, -1).some((column, index) => column.source !== index || column.header !== current.headers[index]) || layout.at(-1)?.header !== NFC_SHAPE_HEADER) {
        throw new Error("ANT columns changed. Reload before saving NFC Shape; no data was written.");
      }
    }
    const headers = layout?.map(column => column.header) ?? current.headers;
    const rows = layout ? current.rows.map(row => layout.map(column => column.source === null ? "" : row[column.source] ?? "")) : current.rows;
    const error = nfcChangesError(headers, rows, input.cells);
    if (error) throw new Error(error);
  }
  if ((source === "audio" || source === "rf") && input.columnLayout?.some((column) => column.source === null || column.header !== current.headers[column.source])) {
    throw new Error("Column names are fixed and new columns cannot be added.");
  }
  if (source === "rf" && category === "data") {
    const headers = input.columnLayout?.map((column) => column.header) ?? current.headers;
    if (input.cells.some((cell) => isRfNumericColumn(headers[cell.column] ?? "") && !isRfNumericValue(cell.value))) {
      throw new Error("Band values must be numbers, percentages, or left blank.");
    }
  }
  if (source === "audio") {
    const headers = input.columnLayout?.map((column) => column.header) ?? current.headers;
    if (input.cells.some((cell) => isAudioNumericColumn(category, headers[cell.column] ?? "") && !isRfNumericValue(cell.value))) {
      throw new Error("Audio values must be numbers, percentages, or left blank.");
    }
  }
  const id = spreadsheetId(source);
  const updates: sheets_v4.Schema$ValueRange[] = [];

  if (input.columnLayout) {
    const metadata = await getSheets().spreadsheets.get({
      spreadsheetId: id,
      fields: "sheets.properties(sheetId,title)",
    }, REQUEST_OPTIONS);
    const sheetId = metadata.data.sheets?.find((item) => item.properties?.title === sheet.title)?.properties?.sheetId;
    if (sheetId === undefined || sheetId === null) throw new Error("找不到 Function 工作表");

    const sources = input.columnLayout.flatMap((column) => column.source === null ? [] : [column.source]);
    if (sources.some((column) => !Number.isInteger(column) || column < 0 || column >= current.headers.length)) {
      throw new Error("列顺序包含无效位置");
    }
    if (new Set(sources).size !== sources.length) throw new Error("列顺序包含重复列");
    if (input.columnLayout.some((column) => !column.header.trim())) throw new Error("表头不能为空");

    const currentOrder = Array.from({ length: current.headers.length }, (_, index) => index);
    const requests: sheets_v4.Schema$Request[] = [];
    sources.forEach((sourceColumn, targetIndex) => {
      const sourceIndex = currentOrder.indexOf(sourceColumn);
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
      requests.push({ deleteDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: sources.length, endIndex: currentOrder.length } } });
    }
    input.columnLayout.forEach((column, targetIndex) => {
      if (column.source !== null) return;
      requests.push({ insertDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: targetIndex, endIndex: targetIndex + 1 }, inheritFromBefore: targetIndex > 0 } });
    });
    if (requests.length) {
      await getSheets().spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } });
    }
    input.columnLayout.forEach((column, index) => {
      updates.push({ range: `${quoteSheet(sheet.title)}!${columnName(index)}1`, values: [[column.header.trim()]] });
    });
  } else if (!current.hasHeaderRow) {
    updates.push({
      range: `${quoteSheet(sheet.title)}!A1:${columnName(current.headers.length - 1)}1`,
      values: [current.headers],
    });
  }
  const columnCount = input.columnLayout?.length ?? current.headers.length;
  for (const cell of input.cells) {
    if (!Number.isInteger(cell.row) || cell.row < 0 || !Number.isInteger(cell.column) || cell.column < 0 || cell.column >= columnCount) {
      throw new Error("无效的单元格位置");
    }
    updates.push({
      range: `${quoteSheet(sheet.title)}!${columnName(cell.column)}${cell.row + 2}`,
      values: [[(source === "ant" && nfcNumericField(current.headers[cell.column] ?? "") || isThermal && SURFACES.includes(current.headers[cell.column])) && cell.value.trim() ? Number(cell.value) : cell.value]],
    });
  }
  if (updates.length > 0) {
    await getSheets().spreadsheets.values.batchUpdate({
      spreadsheetId: id,
      requestBody: { valueInputOption: isThermal ? "RAW" : "USER_ENTERED", data: updates },
    });
  }
  cache.delete(`${source}:${category}`);
}
