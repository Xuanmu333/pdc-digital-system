import { google, type sheets_v4 } from "googleapis";
import {
  MONTH_NAMES,
  PHASES,
  sanitizeSheetTitle,
  type Dimension,
} from "@/lib/constants";
import {
  SCHEDULE_TABLES,
  existingHardwareHeader,
  type ScheduleSheetName,
  type ScheduleTablesData,
  type StatusHistorySheet,
} from "@/lib/schedule-dashboard";
import { createReadCache } from "@/lib/read-cache";
import { issueTableHeader } from "@/lib/issue-table-header";
import { cachedRoadmapDatabase, readRoadmapDatabase, writeRoadmapDatabase } from "./roadmap-database-store";
import { onepageDatabaseRows, roadmapDatabaseView } from "./roadmap-database-model";
import { readClassifications, readDesignOptions } from "./project-classification-store";
import { ClassificationError, classifyProject, designGroups, findClassification, isDesignOption, type Classification, type DesignGroup } from "./project-classifications";

/** 读写权限(服务账号密钥 + 表格共享) */
const SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];

export interface RoadmapData {
  prices: string[]; // 纵向 Price 列表
  months: string[]; // 横向 Year-Month 列表
  cells: Record<string, Record<string, string>>; // cells[price][month] = 一个或多个项目名(每行一个)
}

export interface ScheduleData {
  project: string;
  phases: string[];
  rows: Record<Dimension, Record<string, string>>; // rows.POR[phase] = 值
}

let client: sheets_v4.Sheets | null = null;

function getSheets(): sheets_v4.Sheets {
  if (!client) {
    const auth = new google.auth.GoogleAuth({ scopes: SCOPES });
    client = google.sheets({ version: "v4", auth });
  }
  return client;
}

function requireRoadmapId(): string {
  const id = process.env.ROADMAP_SPREADSHEET_ID;
  if (!id) throw new Error("ROADMAP_SPREADSHEET_ID 未配置");
  return id;
}

function requireScheduleId(): string {
  const id = process.env.SCHEDULE_SPREADSHEET_ID;
  if (!id) throw new Error("SCHEDULE_SPREADSHEET_ID 未配置");
  return id;
}

/** 工作表名非法字符清洗(Google Sheets 表名不能含 / \ : * ? " < > |) */
export { sanitizeSheetTitle } from "@/lib/constants";

async function getSheetId(spreadsheetId: string, title: string): Promise<number | null> {
  const sheets = getSheets();
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const sheet = meta.data.sheets?.find(
    (s) => s.properties?.title?.toLowerCase() === title.toLowerCase(),
  );
  return sheet?.properties?.sheetId ?? null;
}

async function getSheetColumnCount(spreadsheetId: string, title: string): Promise<number | null> {
  const sheets = getSheets();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title,gridProperties.columnCount)",
  });
  const sheet = meta.data.sheets?.find(
    (item) => item.properties?.title?.toLowerCase() === title.toLowerCase(),
  );
  return sheet?.properties?.gridProperties?.columnCount ?? null;
}

async function ensureSheet(spreadsheetId: string, title: string): Promise<void> {
  const sheets = getSheets();
  const exists = await getSheetId(spreadsheetId, title);
  if (exists !== null) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title } } }],
    },
  });
}

/* ============================ Roadmap ============================ */

/** 读取 Roadmap:行1=年份(合并),行2=英文月份,行3+=数据;months 为 "YYYY-MM" 内部 key */
async function loadRoadmap(spreadsheetId: string, sheetTitle: string): Promise<RoadmapData> {
  const sheets = getSheets();
  const snapshot = await cachedRoadmapDatabase(sheets, spreadsheetId, sheetTitle);
  if (snapshot.data) return roadmapDatabaseView(snapshot.data);
  if (!snapshot.exists) {
    return { prices: [], months: [], cells: {} }; // 工作表尚未创建
  }
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A:ZZ`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const rows = res.data.values ?? [];
  const yearRow = rows[0] ?? [];
  const monthRow = rows[1] ?? [];

  // 组合年份+月份名 → "YYYY-MM",并记录列号避免错位
  // 注意:年份行是合并单元格,非左上角列为空,需前向填充
  const monthCols: { month: string; col: number }[] = [];
  const maxCols = Math.max(yearRow.length, monthRow.length);
  let prevYear = "";
  for (let c = 1; c < maxCols; c++) {
    const rawY = String(yearRow[c] ?? "").trim();
    if (rawY) prevYear = rawY;
    if (!prevYear) continue;
    const m = String(monthRow[c] ?? "").trim();
    const mi = MONTH_NAMES.indexOf(m as (typeof MONTH_NAMES)[number]);
    if (mi === -1) continue;
    monthCols.push({ month: `${prevYear}-${String(mi + 1).padStart(2, "0")}`, col: c });
  }
  const months = monthCols.map((x) => x.month);

  const cells: RoadmapData["cells"] = {};
  for (let r = 2; r < rows.length; r++) {
    const price = String(rows[r][0] ?? "").trim();
    if (!price) continue;
    // 同一 price 可能出现多行(重复数据),合并而非覆盖,避免丢失单元格
    cells[price] = cells[price] ?? {};
    for (const { month, col } of monthCols) {
      const v = String(rows[r][col] ?? "").trim();
      if (v) cells[price][month] = v;
    }
  }
  const prices = rows.slice(2).map((r) => String(r[0] ?? "").trim()).filter(Boolean);
  return { prices, months, cells };
}

const roadmapReadCaches = new Map<string, ReturnType<typeof createReadCache<RoadmapData>>>();

function roadmapCache(spreadsheetId: string, sheetTitle: string) {
  const key = `${spreadsheetId}\u0000${sheetTitle}`;
  let cache = roadmapReadCaches.get(key);
  if (!cache) {
    cache = createReadCache(30_000, () => loadRoadmap(spreadsheetId, sheetTitle), 5_000);
    roadmapReadCaches.set(key, cache);
  }
  return cache;
}

export function readRoadmap(spreadsheetId: string = requireRoadmapId(), sheetTitle = "Roadmap"): Promise<RoadmapData> {
  return roadmapCache(spreadsheetId, sheetTitle).get();
}

/** 在 Roadmap 中定位 price 行号与 year+month 列号;不存在则自动追加行/列 */
async function locateRoadmapCell(
  spreadsheetId: string,
  sheetTitle: string,
  price: string,
  month: string,
): Promise<{ row: number; col: number }> {
  const sheets = getSheets();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A1:ZZ3`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const rows = res.data.values ?? [];
  const yearRow = rows[0] ?? [];
  const monthRow = rows[1] ?? [];

  const year = month.slice(0, 4);
  const mi = Number(month.slice(5, 7)) - 1;
  const monthName = MONTH_NAMES[mi];

  // 定位列:year + 月份名组合匹配(年份行合并,前向填充)
  const maxCols = Math.max(yearRow.length, monthRow.length, 2);
  let col = -1;
  let prevYear = "";
  for (let c = 1; c < maxCols; c++) {
    const rawY = String(yearRow[c] ?? "").trim();
    if (rawY) prevYear = rawY;
    if (
      prevYear === year &&
      String(monthRow[c] ?? "").trim() === monthName
    ) {
      col = c + 1; // c 是 0-based 数组索引 → 1-based 列号
      break;
    }
  }
  if (col === -1) {
    // 追加列:插到该年份组的最后一列之后(保持年份连续)
    const sheetId = await getSheetId(spreadsheetId, sheetTitle);
    if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);
    let insertAt = maxCols - 1;
    // 正序前向填充,找该年份组的最后一列(合并单元格非左上角为空)
    let py = "";
    for (let c = 1; c < maxCols; c++) {
      const ry = String(yearRow[c] ?? "").trim();
      if (ry) py = ry;
      if (py === year) insertAt = c;
    }
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            insertDimension: {
              range: {
                sheetId,
                dimension: "COLUMNS",
                startIndex: insertAt,
                endIndex: insertAt + 1,
              },
              inheritFromBefore: false,
            },
          },
        ],
      },
    });
    const colLetter = colToLetters(insertAt + 1);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${sheetTitle}!${colLetter}1:${colLetter}2`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[year], [monthName]] },
    });
    col = insertAt + 1;
  }

  // 定位行:数据区(行3+)中价格匹配;不存在则追加行
  // 关键:必须用 UNFORMATTED_VALUE,否则 4 位数带千分位逗号的 price 会以 "1,599" 字符串返回,
  // 跟前端传来的 number 1599 永远不匹配,导致重复创建行。
  const data = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A3:A500`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const dataRows = data.data.values ?? [];
  // 比较前再 strip 一遍逗号做兜底(防止某些历史 cell 被存成 "1,599" 文本)
  const norm = (v: unknown) => String(v ?? "").replace(/,/g, "").trim();
  let row = dataRows.findIndex((r) => norm(r[0]) === norm(price));
  // DEBUG: 临时日志,看 locateRoadmapCell 实际行为
  console.log(`[locateRoadmapCell] price="${price}" dataRows.length=${dataRows.length} matchedRow=${row}`);
  // 打印前 5 行 + 末尾 5 行 + 包含 "1599" 的所有行
  const first5 = dataRows.slice(0, 5).map((r, i) => `[${i + 3}]${typeof r[0]}=${JSON.stringify(r[0])}`).join(" ");
  const last5 = dataRows.slice(-5).map((r, i) => `[${dataRows.length - 5 + i + 3}]${typeof r[0]}=${JSON.stringify(r[0])}`).join(" ");
  const matches1599 = dataRows.map((r, i) => ({ idx: i + 3, val: String(r[0] ?? "").trim() })).filter(x => x.val === "1599");
  console.log(`[locateRoadmapCell] 前 5: ${first5}`);
  console.log(`[locateRoadmapCell] 末 5: ${last5}`);
  console.log(`[locateRoadmapCell] dataRows 中含 1599 的: ${JSON.stringify(matches1599)}`);
  if (row === -1) {
    // 二次确认:整表 A 列扫一遍(防止原 price 在 >500 行)
    const fullData = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${sheetTitle}!A:A`,
      valueRenderOption: "UNFORMATTED_VALUE",
    });
    const fullRows = fullData.data.values ?? [];
    const fullMatch = fullRows.findIndex((r) => norm(r[0]) === norm(price));
    const full1599 = fullRows.map((r, i) => ({ idx: i + 1, val: norm(r[0]) })).filter(x => x.val === norm(price));
    console.log(`[locateRoadmapCell] 全表 A:A 扫描 matchedRow=${fullMatch} (fullRows.length=${fullRows.length})`);
    console.log(`[locateRoadmapCell] 全表含 ${price}: ${JSON.stringify(full1599)}`);
    if (fullMatch !== -1) {
      row = fullMatch;
    }
  }
  if (row === -1) {
    const lastRow = dataRows.length + 3;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${sheetTitle}!A${lastRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[price]] },
    });
    row = lastRow - 3;
  }
  return { row: row + 3, col }; // 1-based
}

/** 写入 Roadmap 单元格;value 为空字符串即清除(删除数据) */
export async function setRoadmapCell(
  price: string,
  month: string,
  value: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'setCell', price, month, value })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    onepageReadCache.invalidate();
    return;
  }
  await ensureSheet(spreadsheetId, sheetTitle);
  const { row, col } = await locateRoadmapCell(spreadsheetId, sheetTitle, price, month);
  const cell = `${sheetTitle}!${colToLetters(col)}${row}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: cell,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[value]] },
  });
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

/* ============================ Roadmap 增行/增列 ============================ */

/** 新增 Price 行:数值按降序插入(1899→21),非数值追加末尾;已存在则忽略 */
export async function addRoadmapPrice(
  price: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'addPrice', price })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    return;
  }
  const name = price.trim();
  if (!name) throw new Error("Price 不能为空");

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A3:A500`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  // 比较前 strip 逗号,跟 locateRoadmapCell 保持一致(防止 1,599 跟 1599 漏匹配)
  const norm = (v: unknown) => String(v ?? "").replace(/,/g, "").trim();
  const existing = (res.data.values ?? [])
    .map((r) => norm(r[0]))
    .filter(Boolean);
  if (existing.includes(norm(name))) throw new Error(`价格 ${name} 已存在,不能重复添加`);

  const num = Number(name);
  const isNum = Number.isFinite(num);
  let insertAt = existing.length;
  if (isNum) {
    for (let i = 0; i < existing.length; i++) {
      const p = Number(existing[i]);
      if (!Number.isFinite(p) || num > p) {
        insertAt = i;
        break;
      }
    }
  }

  const sheetId = await getSheetId(spreadsheetId, sheetTitle);
  if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);
  // 数据区从行 3(0-based 2)开始,插入空行
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: 2 + insertAt,
              endIndex: 3 + insertAt,
            },
            inheritFromBefore: false,
          },
        },
      ],
    },
  });
  const row = 3 + insertAt;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetTitle}!A${row}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[name]] },
  });
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

/** 新增年份:在表头末尾追加 12 列(年份合并单元格 + Jan..Dec 月份行) */
export async function addRoadmapYear(
  year: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'addYear', year })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    return;
  }
  const y = year.trim();
  if (!/^\d{4}$/.test(y)) throw new Error("年份格式应为 YYYY");

  const sheetId = await getSheetId(spreadsheetId, sheetTitle);
  if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A1:ZZ2`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const rows = res.data.values ?? [];
  const maxCols = Math.max(rows[0]?.length ?? 1, rows[1]?.length ?? 1);

  // 年份已存在检查(年份行合并,前向填充)
  let prevYear = "";
  for (let c = 1; c < maxCols; c++) {
    const ry = String(rows[0]?.[c] ?? "").trim();
    if (ry) prevYear = ry;
    if (prevYear === y) throw new Error(`年份 ${y} 已存在`);
  }

  // 追加 12 列
  const startCol = maxCols;     // 0-based
  const endCol = maxCols + 12;  // 0-based 开区间

  // 工作表网格列数不足时先扩展(默认 grid 只有 97 列)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          updateSheetProperties: {
            properties: {
              sheetId,
              gridProperties: { columnCount: endCol },
            },
            fields: "gridProperties.columnCount",
          },
        },
      ],
    },
  });

  const startL = colToLetters(startCol + 1);
  const endL = colToLetters(endCol);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetTitle}!${startL}1:${endL}2`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [Array(12).fill(y), [...MONTH_NAMES]] },
  });
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          mergeCells: {
            range: {
              sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: startCol,
              endColumnIndex: endCol,
            },
            mergeType: "MERGE_ALL",
          },
        },
      ],
    },
  });
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

async function roadmapHeaderLayout(
  spreadsheetId: string,
  sheetTitle: string,
): Promise<{ months: string[]; columns: number[] }> {
  const sheets = getSheets();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetTitle}!A1:ZZ2`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const rows = res.data.values ?? [];
  const yearRow = rows[0] ?? [];
  const monthRow = rows[1] ?? [];
  const maxCols = Math.max(yearRow.length, monthRow.length);
  const months: string[] = [];
  const columns: number[] = [];
  let year = "";
  for (let column = 1; column < maxCols; column += 1) {
    const rawYear = String(yearRow[column] ?? "").trim();
    if (rawYear) year = rawYear;
    const monthName = String(monthRow[column] ?? "").trim();
    const monthIndex = MONTH_NAMES.indexOf(monthName as (typeof MONTH_NAMES)[number]);
    if (!year || monthIndex < 0) continue;
    months.push(`${year}-${String(monthIndex + 1).padStart(2, "0")}`);
    columns.push(column);
  }
  return { months, columns };
}

async function rewriteRoadmapHeaders(
  spreadsheetId: string,
  sheetId: number,
  sheetTitle: string,
  months: string[],
): Promise<void> {
  const sheets = getSheets();
  if (months.length === 0) return;
  const endColumnIndex = 1 + months.length;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetTitle}!B1:${colToLetters(endColumnIndex)}2`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [
        months.map((month) => month.slice(0, 4)),
        months.map((month) => MONTH_NAMES[Number(month.slice(5, 7)) - 1]),
      ],
    },
  });
  const requests: sheets_v4.Schema$Request[] = [];
  let start = 0;
  while (start < months.length) {
    let end = start + 1;
    while (end < months.length && months[end].slice(0, 4) === months[start].slice(0, 4)) end += 1;
    if (end - start > 1) {
      requests.push({
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 1 + start,
            endColumnIndex: 1 + end,
          },
          mergeType: "MERGE_ALL",
        },
      });
    }
    start = end;
  }
  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  }
}

function validateRoadmapMonth(month: string): string {
  const value = month.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error("月份格式应为 YYYY-MM");
  return value;
}

/** 新增单个月份列，并按年月顺序插入。 */
export async function addRoadmapMonth(
  month: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const value = validateRoadmapMonth(month);
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'addMonth', month })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    return;
  }
  const sheetId = await getSheetId(spreadsheetId, sheetTitle);
  if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);
  const layout = await roadmapHeaderLayout(spreadsheetId, sheetTitle);
  if (layout.months.includes(value)) throw new Error(`月份 ${value} 已存在`);

  const position = layout.months.findIndex((item) => item.localeCompare(value) > 0);
  const insertPosition = position < 0 ? layout.months.length : position;
  const insertColumn = position < 0
    ? (layout.columns.at(-1) ?? 0) + 1
    : layout.columns[position];
  const headerEnd = (layout.columns.at(-1) ?? 0) + 1;
  const columnCount = await getSheetColumnCount(spreadsheetId, sheetTitle);
  if (columnCount === null) throw new Error(`无法读取工作表列数: ${sheetTitle}`);
  const structureRequests: sheets_v4.Schema$Request[] = [];
  if (headerEnd > 1) {
    structureRequests.push({ unmergeCells: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 1, endColumnIndex: headerEnd } } });
  }
  if (insertColumn >= columnCount) {
    structureRequests.push({
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { columnCount: insertColumn + 1 } },
        fields: "gridProperties.columnCount",
      },
    });
  } else {
    structureRequests.push({ insertDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: insertColumn, endIndex: insertColumn + 1 }, inheritFromBefore: false } });
  }
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: structureRequests } });
  const nextMonths = [...layout.months];
  nextMonths.splice(insertPosition, 0, value);
  await rewriteRoadmapHeaders(spreadsheetId, sheetId, sheetTitle, nextMonths);
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

/** 删除单个月份列。 */
export async function deleteRoadmapMonth(
  month: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const value = validateRoadmapMonth(month);
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'deleteMonth', month })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    return;
  }
  const sheetId = await getSheetId(spreadsheetId, sheetTitle);
  if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);
  const layout = await roadmapHeaderLayout(spreadsheetId, sheetTitle);
  const position = layout.months.indexOf(value);
  if (position < 0) throw new Error(`月份 ${value} 不存在`);
  const headerEnd = (layout.columns.at(-1) ?? 0) + 1;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [
      { unmergeCells: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 1, endColumnIndex: headerEnd } } },
      { deleteDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: layout.columns[position], endIndex: layout.columns[position] + 1 } } },
    ] },
  });
  const nextMonths = layout.months.filter((item) => item !== value);
  await rewriteRoadmapHeaders(spreadsheetId, sheetId, sheetTitle, nextMonths);
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

/** 删除一个年份及其全部月份列。 */
export async function deleteRoadmapYear(
  year: string,
  spreadsheetId: string = requireRoadmapId(),
  sheetTitle = "Roadmap",
): Promise<void> {
  const value = year.trim();
  if (!/^\d{4}$/.test(value)) throw new Error("年份格式应为 YYYY");
  const sheets = getSheets();
  if (await writeRoadmapDatabase(sheets, spreadsheetId, sheetTitle, { action: 'deleteYear', year })) {
    roadmapCache(spreadsheetId, sheetTitle).invalidate();
    return;
  }
  const sheetId = await getSheetId(spreadsheetId, sheetTitle);
  if (sheetId === null) throw new Error(`工作表不存在: ${sheetTitle}`);
  const layout = await roadmapHeaderLayout(spreadsheetId, sheetTitle);
  const positions = layout.months.map((month, index) => month.startsWith(`${value}-`) ? index : -1).filter((index) => index >= 0);
  if (positions.length === 0) throw new Error(`年份 ${value} 不存在`);
  const first = positions[0];
  const last = positions[positions.length - 1];
  const headerEnd = (layout.columns.at(-1) ?? 0) + 1;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [
      { unmergeCells: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 1, endColumnIndex: headerEnd } } },
      { deleteDimension: { range: { sheetId, dimension: "COLUMNS", startIndex: layout.columns[first], endIndex: layout.columns[last] + 1 } } },
    ] },
  });
  await rewriteRoadmapHeaders(spreadsheetId, sheetId, sheetTitle, layout.months.filter((month) => !month.startsWith(`${value}-`)));
  roadmapCache(spreadsheetId, sheetTitle).invalidate();
}

/* ============================ Schedule ============================ */

function quotedSheetTitle(title: string): string {
  return `'${title.replaceAll("'", "''")}'`;
}

const GOOGLE_SHEETS_DATE_EPOCH = Date.UTC(1899, 11, 30);

function isScheduleDateField(sheetTitle: ScheduleSheetName, field: string): boolean {
  return sheetTitle.endsWith(" Schedule")
    && !["Project", "Status", "Phase", "Owner", "Regions Config"].includes(field)
    && !field.startsWith("Region ");
}

function scheduleCellValue(sheetTitle: ScheduleSheetName, field: string, value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value) && isScheduleDateField(sheetTitle, field)) {
    return new Date(GOOGLE_SHEETS_DATE_EPOCH + Math.round(value * 86_400_000))
      .toISOString()
      .slice(0, 10);
  }
  const text = String(value ?? "");
  return sheetTitle.endsWith(" Issues") ? text : text.trim();
}

function scheduleTableRecords(
  sheetTitle: ScheduleSheetName,
  values: unknown[][],
): Record<string, Record<string, string>> {
  const header = (values[0] ?? []).map((value) => String(value ?? "").trim());
  if (sheetTitle === "HW Schedule" && values.length) existingHardwareHeader(header);
  if (header[0] !== "Project") return {};

  const records: Record<string, Record<string, string>> = {};
  for (const row of values.slice(1)) {
    const project = String(row[0] ?? "").trim();
    if (!project) continue;
    const record: Record<string, string> = {};
    for (let col = 1; col < header.length; col++) {
      if (!header[col]) continue;
      record[header[col]] = scheduleCellValue(sheetTitle, header[col], row[col]);
    }
    records[project] = record;
  }
  return records;
}

const scheduleTableReads = new Map<string, ReturnType<typeof createReadCache<ScheduleTablesData>>>();

export async function readSchedulePlanTables() {
  if (process.env.PDC_DATABASE_ID) return (await import("./unified-database-store")).readUnifiedPlanMetadata();
  const names = ["HW Schedule", "SW Schedule", "Camera Schedule"] as const;
  const {data} = await getSheets().spreadsheets.values.batchGet({spreadsheetId:requireScheduleId(),ranges:names.map(quotedSheetTitle),valueRenderOption:"UNFORMATTED_VALUE",dateTimeRenderOption:"SERIAL_NUMBER"});
  return Object.fromEntries(names.map((name,i)=>[name,scheduleTableRecords(name,data.valueRanges?.[i]?.values??[])])) as Pick<ScheduleTablesData,typeof names[number]>;
}

export function readScheduleDashboardTables(spreadsheetId: string = requireScheduleId()): Promise<ScheduleTablesData> {
  if (process.env.PDC_DATABASE_ID && spreadsheetId === requireScheduleId()) return import('./unified-database-store').then(store => store.readUnifiedDashboard());
  let cache = scheduleTableReads.get(spreadsheetId);
  if (!cache) {
    cache = createReadCache(30_000, () => loadScheduleDashboardTables(spreadsheetId), 5_000);
    scheduleTableReads.set(spreadsheetId, cache);
  }
  return cache.get();
}

/** Baseline owners and undated records for the selected project, never the whole dashboard. */
export async function readDashboardProject(project: string): Promise<ScheduleTablesData> {
  if (process.env.PDC_DATABASE_ID) return (await import('./unified-database-store')).readUnifiedDashboard(project);
  const names = Object.keys(SCHEDULE_TABLES) as ScheduleSheetName[];
  const spreadsheetId = requireScheduleId(), values = getSheets().spreadsheets.values;
  const get = (ranges: string[]) => values.batchGet({ spreadsheetId, ranges, valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" }).then(r => r.data.valueRanges ?? []);
  const index = await get(names.flatMap(n => [quotedSheetTitle(n)+"!1:1", quotedSheetTitle(n)+"!A:A"]));
  const rows = names.flatMap((n,i) => {
    const row = (index[i*2+1]?.values??[]).map(r => String(r[0]??"").trim()).lastIndexOf(project);
    return row<1 ? [] : [{n, row:row+1, header:index[i*2]?.values?.[0]??[]}];
  });
  const selected = rows.length ? await get(rows.map(({n,row}) => quotedSheetTitle(n)+"!"+row+":"+row)) : [];
  const tables = Object.fromEntries(names.map(n=>[n,{}])) as ScheduleTablesData;
  rows.forEach(({n,header},i)=>{
    const row = selected[i]?.values?.[0];
    if (!row || String(row[0]??"").trim()!==project) throw new Error("Project rows changed. Retry.");
    tables[n]=scheduleTableRecords(n,[header,row]);
  });
  return tables;
}

async function loadScheduleDashboardTables(
  spreadsheetId: string = requireScheduleId(),
): Promise<ScheduleTablesData> {
  const names = Object.keys(SCHEDULE_TABLES) as ScheduleSheetName[];
  const sheets = getSheets();
  const response = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: names.map(quotedSheetTitle),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  const entries = names.map((name, index) => [
    name,
    scheduleTableRecords(name, (response.data.valueRanges?.[index]?.values ?? []) as unknown[][]),
  ] as const);
  return Object.fromEntries(entries) as ScheduleTablesData;
}

const hardwareReadCache = createReadCache(30_000, async (): Promise<Record<string, Record<string, string>>> => {
  const response = await getSheets().spreadsheets.values.get({
    spreadsheetId: requireScheduleId(),
    range: quotedSheetTitle("HW Schedule"),
    valueRenderOption: "UNFORMATTED_VALUE",
    dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return scheduleTableRecords("HW Schedule", (response.data.values ?? []) as unknown[][]);
}, 5_000);

export function readHardwareSchedule(): Promise<Record<string, Record<string, string>>> {
  if (process.env.PDC_DATABASE_ID) return import('./unified-database-store').then(store => store.readUnifiedHardwareMetadata());
  return hardwareReadCache.get();
}

async function ensureScheduleTableHeader(
  sheetTitle: ScheduleSheetName,
  spreadsheetId: string,
): Promise<readonly string[]> {
  const sheets = getSheets();
  await ensureSheet(spreadsheetId, sheetTitle);
  const expected = SCHEDULE_TABLES[sheetTitle];

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title,gridProperties)",
  });
  const props = meta.data.sheets?.find((sheet) => sheet.properties?.title === sheetTitle)?.properties;
  if (props?.sheetId == null) throw new Error(`工作表不存在: ${sheetTitle}`);
  if (sheetTitle === "HW Heatmap" || sheetTitle === "Camera Heatmap") {
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!1:1` });
    const current = (response.data.values?.[0] ?? []).map(value => String(value ?? "").trim());
    const originalFields = expected.slice(0, expected.indexOf("Comments Config"));
    if (current.some(Boolean) && !originalFields.every((field, index) => current[index] === field)) {
      throw new Error(`${sheetTitle} 表头与原有 Heatmap 列不一致，已停止写入以避免覆盖数据`);
    }
    const header = current.some(Boolean) ? current : [...originalFields];
    if (new Set(header.filter(Boolean)).size !== header.filter(Boolean).length) {
      throw new Error(`${sheetTitle} 存在重名表头，已停止写入以避免错列`);
    }
    const missing = expected.filter(field => !header.includes(field));
    const next = [...header, ...missing];
    if ((props.gridProperties?.columnCount ?? 0) < next.length) {
      await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{
        updateSheetProperties: { properties: { sheetId: props.sheetId, gridProperties: { columnCount: next.length } }, fields: "gridProperties.columnCount" },
      }] } });
    }
    if (!current.some(Boolean) || missing.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!A1:${colToLetters(next.length)}1`,
        valueInputOption: "RAW", requestBody: { values: [next] },
      });
    }
    return next;
  }
  if (sheetTitle.endsWith(" Issues")) {
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!1:1` });
    const current = (response.data.values?.[0] ?? []).map(value => String(value ?? "").trim());
    let next = issueTableHeader(sheetTitle, current, expected);
    if (!current.some(Boolean) || next.length > current.length) {
      const table = await sheets.spreadsheets.values.get({ spreadsheetId, range: quotedSheetTitle(sheetTitle) });
      next = issueTableHeader(sheetTitle, current, expected, table.data.values?.slice(1) ?? []);
      if ((props.gridProperties?.columnCount ?? 0) < next.length) {
        await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{
          updateSheetProperties: { properties: { sheetId: props.sheetId, gridProperties: { columnCount: next.length } }, fields: "gridProperties.columnCount" },
        }] } });
      }
      const start = current.some(Boolean) ? next.length - expected.filter(field => !current.includes(field)).length : 0;
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!${colToLetters(start + 1)}1:${colToLetters(next.length)}1`,
        valueInputOption: "RAW", requestBody: { values: [next.slice(start)] },
      });
    }
    return next;
  }
  if (sheetTitle === "HW Schedule") {
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!1:1` });
    const header = response.data.values?.[0] ?? [];
    if (header.some(value => String(value ?? "").trim())) return existingHardwareHeader(header);
    const data = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(sheetTitle)}!2:1000` });
    if (data.data.values?.some(row => row.some(value => String(value ?? "").trim()))) throw new Error("HW Schedule 已有数据但表头为空，停止写入以避免日期错列");
  }
  const currentColumns = props.gridProperties?.columnCount ?? 0;
  if (currentColumns < expected.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          updateSheetProperties: {
            properties: {
              sheetId: props.sheetId,
              gridProperties: { columnCount: expected.length },
            },
            fields: "gridProperties.columnCount",
          },
        }],
      },
    });
  }

  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${quotedSheetTitle(sheetTitle)}!1:1`,
  });
  const current = (headerRes.data.values?.[0] ?? []).map((value) => String(value ?? "").trim());
  const matches = expected.every((field, index) => current[index] === field);
  if (!matches) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${quotedSheetTitle(sheetTitle)}!A1:${colToLetters(expected.length)}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[...expected]] },
    });
  }
  return expected;
}

const scheduleHeaderCaches = new Map<string, ReturnType<typeof createReadCache<readonly string[]>>>();

export async function setScheduleDashboardCell(
  sheetTitle: ScheduleSheetName,
  project: string,
  field: string,
  value: string,
  spreadsheetId: string = requireScheduleId(),
): Promise<void> {
  await setScheduleDashboardCells([{ sheet: sheetTitle, project, field, value }], spreadsheetId);
}

export type ScheduleCellEdit = { sheet: ScheduleSheetName; project: string; field: string; value: string };

export async function setScheduleDashboardCells(edits: ScheduleCellEdit[], spreadsheetId = requireScheduleId()): Promise<void> {
  if (process.env.PDC_SCHEDULE_READ_ONLY === '1') throw new Error('Schedule migration is in progress. Please retry shortly.');
  if (process.env.PDC_DATABASE_ID && spreadsheetId === requireScheduleId()) return (await import('./unified-database-store')).setUnifiedMetadata(edits);
  if (!edits.length) return;
  const titles = [...new Set(edits.map(edit => edit.sheet))];
  const headers = new Map(await Promise.all(titles.map(async title => {
    const key = `${spreadsheetId}:${title}`;
    let cache = scheduleHeaderCaches.get(key);
    if (!cache) {
      cache = createReadCache(30_000, () => ensureScheduleTableHeader(title, spreadsheetId));
      scheduleHeaderCaches.set(key, cache);
    }
    return [title, title === "HW Schedule" ? await ensureScheduleTableHeader(title, spreadsheetId) : await cache.get()] as const;
  })));
  for (const edit of edits) if (headers.get(edit.sheet)!.indexOf(edit.field as never) <= 0) throw new Error(`未知字段: ${edit.sheet} / ${edit.field}`);
  const sheets = getSheets();
  const response = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges: titles.map(title => `${quotedSheetTitle(title)}!A2:A1000`) });
  const projects = new Map(titles.map((title, index) => [title, (response.data.valueRanges?.[index]?.values ?? []).map(row => String(row[0] ?? "").trim())]));
  const data: sheets_v4.Schema$ValueRange[] = [];
  for (const edit of edits) {
    const rows = projects.get(edit.sheet)!, project = edit.project.trim();
    let index = rows.indexOf(project);
    if (index === -1) {
      index = rows.length; rows.push(project);
      data.push({ range: `${quotedSheetTitle(edit.sheet)}!A${index + 2}`, values: [[project]] });
    }
    const column = headers.get(edit.sheet)!.indexOf(edit.field as never) + 1;
    data.push({ range: `${quotedSheetTitle(edit.sheet)}!${colToLetters(column)}${index + 2}`, values: [[edit.value]] });
  }
  // These editable status fields are strings, including rich text and JSON configs.
  await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: "RAW", data } });
  scheduleTableReads.get(spreadsheetId)?.invalidate();
  if (titles.includes("HW Schedule")) hardwareReadCache.invalidate();
}

const STATUS_HISTORY_SHEET = "Status Versions";
const STATUS_HISTORY_HEADER = ["Key", "Project", "Section", "Week", "Data", "Saved At"];

function statusHistoryKey(project: string, sheet: StatusHistorySheet, week: string): string {
  return JSON.stringify([project, sheet, week]);
}

function statusHistoryRecord(sheet: StatusHistorySheet, input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const allowed = new Set<string>(SCHEDULE_TABLES[sheet].filter(field => field !== "Project"));
  return Object.fromEntries(Object.entries(input).filter((entry): entry is [string, string] => allowed.has(entry[0]) && typeof entry[1] === "string"));
}

const statusHistoryRead = createReadCache(30_000, async () => {
  const spreadsheetId = requireScheduleId();
  if (await getSheetId(spreadsheetId, STATUS_HISTORY_SHEET) === null) return [];
  const response = await getSheets().spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(STATUS_HISTORY_SHEET)}!A:F`, valueRenderOption: "UNFORMATTED_VALUE" });
  const rows = response.data.values ?? [];
  if (!rows[0]?.some(Boolean)) return [];
  if (STATUS_HISTORY_HEADER.some((field, index) => rows[0]?.[index] !== field)) throw new Error("Status Versions 表头不匹配，已停止读取历史记录");
  return rows.slice(1);
}, 5_000);

export async function readProjectStatusVersions(project: string): Promise<Partial<Record<StatusHistorySheet, Record<string, Record<string, string>>>>> {
  if (process.env.PDC_DATABASE_ID) return (await import('./unified-database-store')).readUnifiedVersions(project);
  const rows = await statusHistoryRead.get();
  const versions: Partial<Record<StatusHistorySheet, Record<string, Record<string, string>>>> = {};
  for (const row of rows) {
    const sheet = String(row[2] ?? "") as StatusHistorySheet, week = String(row[3] ?? "");
    if (!SCHEDULE_TABLES[sheet] || (!sheet.endsWith(" Heatmap") && !sheet.endsWith(" Issues")) || row[0] !== statusHistoryKey(project, sheet, week)) continue;
    try { (versions[sheet] ??= {})[week] = statusHistoryRecord(sheet, JSON.parse(String(row[4] ?? "{}"))); } catch { /* Ignore a damaged snapshot without inventing history. */ }
  }
  return versions;
}

export async function saveStatusVersion(project: string, sheet: StatusHistorySheet, week: string, input: Record<string, string>): Promise<Record<string, string>> {
  return (await saveStatusVersions(project, week, [{ sheet, record: input }]))[sheet]!;
}

export async function saveStatusVersions(project: string, week: string, entries: { sheet: StatusHistorySheet; record: Record<string, string> }[]): Promise<Partial<Record<StatusHistorySheet, Record<string, string>>>> {
  if (process.env.PDC_SCHEDULE_READ_ONLY === '1') throw new Error('Schedule migration is in progress. Please retry shortly.');
  if (process.env.PDC_DATABASE_ID) return (await import('./unified-database-store')).saveUnifiedVersions(project, week, entries);
  const spreadsheetId = requireScheduleId(), sheets = getSheets();
  const savedAt = new Date().toISOString();
  const records: Partial<Record<StatusHistorySheet, Record<string, string>>> = {};
  const values = entries.map(({ sheet, record }) => {
    const data = statusHistoryRecord(sheet, record), serialized = JSON.stringify(data);
    if (serialized.length > 45_000) throw new Error("This weekly version is too large for one Google Sheets cell. Shorten the text before saving.");
    records[sheet] = data;
    return [statusHistoryKey(project, sheet, week), project, sheet, week, serialized, savedAt];
  });
  try { await ensureSheet(spreadsheetId, STATUS_HISTORY_SHEET); }
  catch (error) { if (await getSheetId(spreadsheetId, STATUS_HISTORY_SHEET) === null) throw error; }
  const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quotedSheetTitle(STATUS_HISTORY_SHEET)}!A1:F1` });
  const rows = response.data.values ?? [];
  if (!rows[0]?.some(Boolean)) {
    await sheets.spreadsheets.values.update({ spreadsheetId, range: `${quotedSheetTitle(STATUS_HISTORY_SHEET)}!A1:F1`, valueInputOption: "RAW", requestBody: { values: [STATUS_HISTORY_HEADER] } });
  } else if (STATUS_HISTORY_HEADER.some((field, index) => rows[0]?.[index] !== field)) {
    throw new Error("Status Versions 表头不匹配，已停止写入以避免覆盖数据");
  }
  await sheets.spreadsheets.values.append({
    spreadsheetId, range: `${quotedSheetTitle(STATUS_HISTORY_SHEET)}!A:F`,
    valueInputOption: "RAW", insertDataOption: "INSERT_ROWS",
    requestBody: { values },
  });
  statusHistoryRead.invalidate();
  return records;
}

/** 读取某项目的 Schedule;工作表不存在时返回 null(未录入) */
export async function readSchedule(
  project: string,
  spreadsheetId: string = requireScheduleId(),
): Promise<ScheduleData | null> {
  const title = sanitizeSheetTitle(project);
  const sheets = getSheets();
  const exists = await getSheetId(spreadsheetId, title);
  if (exists === null) return null;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${title}!A1:Z10`,
  });
  const rows = res.data.values ?? [];
  const phases = (rows[0] ?? []).slice(1).filter(Boolean);

  const rowByDim: Record<string, string[]> = {};
  for (const r of rows.slice(1)) {
    if (r[0]) rowByDim[r[0]] = r.slice(1);
  }
  const toRecord = (vals?: string[]): Record<string, string> => {
    const rec: Record<string, string> = {};
    phases.forEach((p, i) => {
      if (vals?.[i]) rec[p] = vals[i];
    });
    return rec;
  };

  return {
    project,
    phases,
    rows: {
      POR: toRecord(rowByDim["POR"]),
      CWV: toRecord(rowByDim["CWV"]),
      Gap: {},
    },
  };
}

/** 写入某项目 Schedule 单元格(创建项目工作表不存在时自动创建) */
export async function setScheduleCell(
  project: string,
  dimension: "POR" | "CWV",
  phase: string,
  value: string,
  spreadsheetId: string = requireScheduleId(),
): Promise<void> {
  if (process.env.PDC_SCHEDULE_READ_ONLY === '1') throw new Error('Schedule data is being migrated. Please retry shortly.');
  if (process.env.PDC_DATABASE_ID) throw new Error('Use the shared project schedule editor to save dates. This legacy per-project sheet endpoint is no longer used.');
  const title = sanitizeSheetTitle(project);
  const sheets = getSheets();
  await ensureSheet(spreadsheetId, title);

  // 初始化表结构(幂等):首行 = 阶段表头,首列 = POR/CWV/Gap
  const header = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${title}!A1:Z3`,
  });
  const headerRow = header.data.values?.[0] ?? [];
  if (!headerRow.includes(phase) || headerRow[0] !== "") {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${title}!A1:R1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["", ...PHASES]] },
    });
  }
  if (!header.data.values?.[1]?.[0] || !header.data.values?.[2]?.[0]) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${title}!A2:A3`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["POR"], ["CWV"]] },
    });
  }

  const col = (PHASES as readonly string[]).indexOf(phase);
  if (col === -1) throw new Error(`未知阶段: ${phase}`);
  const row = dimension === "POR" ? 2 : 3;
  const cell = `${title}!${colToLetters(col + 1)}${row}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: cell,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[value]] },
  });
}

/* ============================ 项目元数据 ============================ */

export interface ProjectMeta {
  designAssignment?:string;
  /** Design Team(可能为空 → uncategorized) */
  designTeam: string;
  /** Product Family(可能为空 → uncategorized) */
  productFamily: string;
}

/* ============================ 工具 ============================ */

function colToLetters(n: number): string {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

import { ONEPAGE_FIELDS } from "@/lib/constants";

/** Onepage 表:项目详情字段(表头 = 字段名,每行一个项目,A 列为 Project 名) */
const ONEPAGE_HEADER = ["Project", ...ONEPAGE_FIELDS];

interface OnepageData {
  header: string[];
  rows: Record<string, string>[];
  /** 表头所在行(0-based);-1 表示表头不存在 */
  headerRow: number;
}

/** 读 Onepage 全表;自动查找含 "Project" 的表头行(不一定在第 1 行) */
async function loadOnepage(): Promise<OnepageData> {
  const sheets = getSheets();
  const snapshot = await cachedRoadmapDatabase(sheets, requireRoadmapId(), 'Roadmap');
  if (snapshot.data) {
    const rows=onepageDatabaseRows(snapshot.data);
    rows.forEach((row,i)=>{const link=snapshot.assignments?.get(snapshot.data.projects[i].project_id);if(link)row["Design Assignment"]=link.value;});
    return {header:ONEPAGE_HEADER,rows,headerRow:0};
  }
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: requireRoadmapId(),
    range: "Onepage!A1:Z1000",
  });
  const values = res.data.values ?? [];
  // 在前 5 行内找表头行
  let headerRow = -1;
  for (let i = 0; i < Math.min(values.length, 5); i++) {
    if ((values[i] ?? []).includes("Project")) {
      headerRow = i;
      break;
    }
  }
  if (headerRow === -1) {
    // 表头不存在(空表或首行空):返回空结构,由写入方负责创建表头
    return { header: [], rows: [], headerRow: -1 };
  }
  const header = values[headerRow];
  const rows = values.slice(headerRow + 1).map((r) => {
    const obj: Record<string, string> = {};
    header.forEach((h, i) => {
      obj[h] = r[i]?.trim() ?? "";
    });
    return obj;
  });
  return { header, rows, headerRow };
}

const onepageReadCache = createReadCache(30_000, loadOnepage, 5_000);
export function invalidateProjectSheetCaches() {
  for (const cache of [...roadmapReadCaches.values(), ...scheduleTableReads.values()]) cache.invalidate();
  onepageReadCache.invalidate(); hardwareReadCache.invalidate(); statusHistoryRead.invalidate();
}

function readOnepage(): Promise<OnepageData> {
  return onepageReadCache.get();
}

/** 读 Onepage 表的筛选选项(Design Team=B 列,Product Family=C 列,去重) */
export async function readOnepageFilterOptions(): Promise<{
  designs: string[];
  families: string[];
  categoryMapping: Record<string,string>;
  designGroups: DesignGroup[];
  hasUncategorized: boolean;
}> {
  const [{rows}, options, children] = await Promise.all([readOnepage(),readClassifications(),readDesignOptions()]);
  const designs = new Set(options.filter(r=>r.kind==="team").map(r=>r.name));
  const families = new Set(options.filter(r=>r.kind==="family").map(r=>r.name));
  let hasUncategorized = false;
  for (const r of rows) {
    const {designTeam:d,productFamily:f}=classifyProject(options,r["Design Team"]??"",r["Product Family"]??"");
    if (!d || !f) hasUncategorized = true;
  }
  return {
    designs: [...designs],
    families: [...families],
    designGroups:designGroups(options,children),
    categoryMapping:Object.fromEntries(options.filter(r=>r.kind==="family").map(r=>[r.name,r.category])),
    hasUncategorized,
  };
}

/** 读 Onepage 表的项目元数据映射(project → Design Team / Product Family) */
export async function readOnepageProjectMeta(includeDesignAssignment=false) {
  const [{rows},options] = await Promise.all([readOnepage(),readClassifications()]);
  const meta: Record<string, ReturnType<typeof classifyProject>&{designAssignment?:string}> = {};
  for (const r of rows) {
    const p = r["Project"]?.trim();
    if (!p) continue;
    meta[p] = classifyProject(options,r["Design Team"]??"",r["Product Family"]??"");
    if(includeDesignAssignment&&r["Design Assignment"]){
      const team=findClassification(options,"team",meta[p].designTeam);
      if((team?.key==="Inhouse"&&r["Design Assignment"].startsWith("pd:"))||(team?.key==="ODM"&&r["Design Assignment"].startsWith("vendor:")))meta[p].designAssignment=r["Design Assignment"];
    }
  }
  return meta;
}

/** 读单个项目详情(Onepage 表);无数据返回空对象 */
export async function readProjectDetails(
  project: string,
): Promise<Record<string, string>> {
  const [{rows},options] = await Promise.all([readOnepage(),readClassifications()]);
  const p = project.trim();
  const row=rows.find(r=>r.Project===p);if(!row)return {};
  const meta=classifyProject(options,row["Design Team"]??"",row["Product Family"]??"");
  const assignment=row["Design Assignment"]??"",team=findClassification(options,"team",meta.designTeam);
  return {...row,"Design Team":meta.designTeam,"Product Family":meta.productFamily,"Design Assignment":
    (team?.key==="Inhouse"&&assignment.startsWith("pd:"))||(team?.key==="ODM"&&assignment.startsWith("vendor:"))?assignment:""};
}

export async function assertClassificationUnused(item:Classification) {
  const snapshot=await readRoadmapDatabase(getSheets(),requireRoadmapId(),"Roadmap");
  if(!snapshot.data)throw new ClassificationError("Cannot verify Roadmap assignments. Nothing was deleted.");
  const used=isDesignOption(item.kind)
    ? Array.from(snapshot.assignments!.values()).some(a=>a.value===item.kind+":"+item.key)
    : snapshot.data.projects.some(p=>p[item.kind==="team"?"design_team":"product_family"].trim().toLowerCase()===item.name.toLowerCase());
  if(used)throw new ClassificationError("This option is used by a Roadmap project. Reassign it in Roadmap before deleting.");
}

export async function syncRoadmapClassification(item:Classification,previousName:string) {
  const ok=await writeRoadmapDatabase(getSheets(),requireRoadmapId(),"Roadmap",{action:"renameClassification",
    column:item.kind==="team"?"design_team":"product_family",names:[previousName],name:item.name});
  if(!ok)throw Error("Roadmap is not using its project database.");
  invalidateProjectSheetCaches();
}

/** 写入/更新项目详情(Onepage 表);已存在则更新该行,否则追加新行 */
export async function writeProjectDetails(
  project: string,
  fields: Record<string, string>,
): Promise<void> {
  const sheets = getSheets();
  if("Design Assignment" in fields&&!("Design Team" in fields))throw Error("Select a Design Team with its assignment.");
  if("Design Team" in fields || "Product Family" in fields || "Design Assignment" in fields) {
    const options=await readClassifications();
    fields={...fields};
    for(const [label,kind] of [["Design Team","team"],["Product Family","family"]] as const)if(fields[label]){
      const item=findClassification(options,kind,fields[label]);if(!item)throw Error("Unknown "+label+". Reload the classification options.");
      fields[label]=item.name;
    }
    const team=findClassification(options,"team",fields["Design Team"]??"");
    if(fields["Design Assignment"]!==undefined&&typeof fields["Design Assignment"]!=="string")throw Error("Choose a single PD or vendor.");
    if(fields["Design Assignment"]){
      const group=designGroups(options,await readDesignOptions()).find(g=>g.team===team?.name);
      if(!group?.options.some(o=>o.value===fields["Design Assignment"]))throw Error("The selected PD or vendor does not belong to this Design Team.");
    }
  }
  if (await writeRoadmapDatabase(sheets, requireRoadmapId(), 'Roadmap', { action: 'saveDetails', project, fields })) {
    onepageReadCache.invalidate();
    roadmapCache(requireRoadmapId(), 'Roadmap').invalidate();
    return;
  }
  if(fields["Design Assignment"])throw Error("Design assignments require the Roadmap database.");
  const { rows, headerRow } = await loadOnepage();
  const rowIdx = rows.findIndex((r) => r["Project"] === project.trim());
  const values = ONEPAGE_HEADER.map((h) =>
    h === "Project" ? project : fields[h] ?? "",
  );
  if (rowIdx >= 0) {
    // 更新已有数据行
    await sheets.spreadsheets.values.update({
      spreadsheetId: requireRoadmapId(),
      range: `Onepage!A${headerRow + rowIdx + 2}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [values] },
    });
  } else if (headerRow === -1) {
    // 表头不存在:先写入表头到第 1 行,再追加数据到第 2 行
    await sheets.spreadsheets.values.update({
      spreadsheetId: requireRoadmapId(),
      range: "Onepage!A1",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [ONEPAGE_HEADER] },
    });
    await sheets.spreadsheets.values.append({
      spreadsheetId: requireRoadmapId(),
      range: "Onepage!A2:Z",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [values] },
    });
  } else {
    // 追加数据行
    await sheets.spreadsheets.values.append({
      spreadsheetId: requireRoadmapId(),
      range: "Onepage!A2:Z",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [values] },
    });
  }
  onepageReadCache.invalidate();
}
