import './lib/pdc-maintenance-env.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const { RESOURCE_DATABASE_COLUMNS: columns, RESOURCE_DATABASE_TABLES: names } = await import('../src/lib/resource-database-model.ts');
const dictionaryId = '18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo';
const resourceId = '1GMxINYpqPzCy4FZV3DGJylVCmsmy6cBR7qslE19_crw';
const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
const options = { timeout: 30_000, retry: false };
const fields = [];
const system = '系统维护；不要手动更改 ID、外键或顺序';
const edit = '通过 Resource 页面编辑，后台按类型写入';
const add = (table, field, label, type, sql, meaning, key = '—', empty = '不可空', owner = edit) => fields.push([names[table], field, label, type, sql, meaning, key, empty, owner]);
add('projects', 'resource_project_id', 'Resource 项目标识', '文本 UUID', 'UUID', 'Resource 内稳定项目身份；项目名称不是外键，保存时不重建标识。', '主键', '不可空', system);
add('projects', 'project_name', '项目名称', '文本', 'TEXT', '一个项目一行，名称唯一；不能使用保留名称 Archived (unitemized)。', '唯一键');
add('projects', 'roadmap_project_id', 'Roadmap 项目标识', '文本', 'TEXT', '可选关联 Roadmap 工作簿 Onepage.project_id。迁移时按名称精确匹配填入；独立项目及后续新增项目可为空。当前页面仍保留原项目列表与来源判断逻辑。', '可选外部关联：Roadmap / Onepage.project_id', '空白表示未建立关联；未来转 NULL', system);
add('assignments', 'assignment_id', '项目分配关系标识', '文本 UUID', 'UUID', '唯一标识项目与团队、职能的关系；所有月份投入引用此标识。', '主键', '不可空', system);
const group = table => add(table, 'group_id', '团队代码', '文本', 'TEXT + CHECK', 'pdi-ii=PDI&II；pdiii=PDIII；pdiv=PDIV。不能用工作表名称或位置代替。', '联合唯一键的一部分');
const fn = table => add(table, 'function_code', '职能代码', '文本', 'TEXT + CHECK', '必须属于该团队现有职能：PDI&II 为 TPM/BB/ME/ANT/RF；PDIII 增加 Audio；PDIV 为 TPM/BB/ME/RF/ANT/PD KP。', '联合唯一键的一部分');
const month = table => add(table, 'period', '月份', '文本 YYYY-MM', 'TEXT + 月份检查，或首日 DATE', '一个月份，例如 2026-11；只包含月，不代表某个业务日期。若未来使用 DATE，统一转换为每月首日并设置约束。', '联合主键的一部分');
const sort = table => add(table, 'sort_order', '显示顺序', '非负整数', 'INTEGER', '保留项目行与空投入行的显示顺序；可以不连续，不是主键。', '—', '不可空', system);
group('assignments'); fn('assignments');
add('assignments', 'resource_project_id', '所属项目标识', '文本 UUID', 'UUID', '引用 Resource 项目主表；同一团队、职能、项目只能有一条关系。', '外键 resource_projects.resource_project_id；联合唯一键 (group_id,function_code,resource_project_id)', '不可空', system);
add('assignments', 'is_archived', '是否归档', '布尔值', 'BOOLEAN', 'TRUE=归档；FALSE=未归档。作用于该团队/职能/项目的全部年份。存储真实逻辑值并显示 TRUE/FALSE，不使用复选框或文本符号。');
group('capacities'); month('capacities'); fn('capacities');
add('capacities', 'headcount', '当前可用人数', '非负数值', 'NUMERIC', '该团队、月份、职能的可用人数；保留小数。人数记录缺失与人数为 0 不同。');
add('allocations', 'assignment_id', '所属分配关系', '文本 UUID', 'UUID', '引用团队/职能/项目关系；与 period 一起唯一定位一条月度投入。', '外键 resource_assignments.assignment_id；联合主键 (assignment_id,period)', '不可空', system);
month('allocations');
add('allocations', 'allocated_fte', '项目投入人数', '非负数值或空白', 'NUMERIC NULL', '保留小数；0 表示明确的零投入。空白表示已创建项目行但未填写投入，不能转换成 0。', '—', '允许空白；未来转 NULL');
add('allocations', 'source', '项目来源', '文本或空白', 'TEXT NULL + CHECK', 'roadmap=明确选择 Roadmap；other=自定义项目；空白保留旧页面按 Roadmap 项目名自动判断的逻辑。', '—', '空白表示自动判断；未来转 NULL，不应强制改成 other');
sort('allocations');
group('unitemized'); month('unitemized'); fn('unitemized');
add('unitemized', 'allocated_fte', '未细分归档投入', '非负数值', 'NUMERIC', '原 Archived (unitemized) 的汇总投入，不是假项目，不应写入项目主表；页面仍按原名称展示。');
sort('unitemized');
const tables = [
  [names.projects, 'Resource 项目主表', '一个项目', 'resource_project_id；project_name 唯一', '被 resource_assignments 引用；可选链接 Onepage', '稳定 ID；项目名集中存储；删除月度投入不删除项目主表。'],
  [names.assignments, '项目与团队/职能关系', '一个团队、职能、项目的关联', 'assignment_id；(group_id,function_code,resource_project_id) 唯一', 'resource_project_id → resource_projects；1→N resource_allocations', 'is_archived 是真实布尔值，不使用复选框；归档跨年份生效。'],
  [names.capacities, '可用人数', '一个团队、月份、职能的人数', '(group_id,period,function_code)', '团队/职能代码来自现有配置', 'headcount 使用非负数值；保留小数；缺失与 0 不同。'],
  [names.allocations, '项目月度投入', '一条项目分配关系在一个月份的投入', '(assignment_id,period)', 'assignment_id → resource_assignments', '空投入保留为可空数值；来源可空表示旧有自动判断；保留行顺序。'],
  [names.unitemized, '未细分归档投入', '一个团队、月份、职能的历史汇总投入', '(group_id,period,function_code)', '独立汇总事实，不引用假项目', '对应 Archived (unitemized)；数值不可空；不将历史汇总猜测分配给具体项目。'],
];
const cell = text => ({ userEnteredValue: { stringValue: text } });
const linkFormula = `=HYPERLINK("https://docs.google.com/spreadsheets/d/${resourceId}/edit","打开工作簿")`;
const write = (sheetId, rowIndex, rows) => ({ updateCells: { start: { sheetId, rowIndex, columnIndex: 0 }, rows: rows.map(row => ({ values: row.map((v, i) => i === 1 && v === linkFormula ? { userEnteredValue: { formulaValue: v } } : cell(v)) })), fields: 'userEnteredValue' } });
async function main() {
  const before = (await api.spreadsheets.get({ spreadsheetId: dictionaryId, includeGridData: true }, options)).data;
  const read = async () => (await api.spreadsheets.values.batchGet({ spreadsheetId: dictionaryId, ranges: ['表说明', '字段说明'], valueRenderOption: 'FORMULA' }, options)).data.valueRanges.map(r => r.values);
  const [oldTables, oldFields] = await read();
  assert.equal(oldTables[2][0], 'Workbook 名称'); assert.equal(oldFields[0][3], '字段名');
  assert.ok(!oldFields.some(r => r[2]?.startsWith('resource_')), 'Resource explanations already exist; do not append twice');
  const insertAt = oldTables.findIndex(r => r[0] === '使用约定');
  assert.ok(insertAt > 3);
  const meta = (await api.spreadsheets.get({ spreadsheetId: resourceId, fields: 'properties.title' }, options)).data;
  const sourceHeaders = (await api.spreadsheets.values.batchGet({ spreadsheetId: resourceId, ranges: tables.map(t => `'${t[0]}'!1:1`) }, options)).data.valueRanges;
  for (const [i, table] of Object.keys(names).entries()) {
    assert.deepEqual(fields.filter(f => f[0] === names[table]).map(f => f[1]), columns[table]);
    assert.deepEqual(sourceHeaders[i].values[0], columns[table]);
  }
  const tableRows = tables.map(row => [meta.properties.title, linkFormula, ...row]);
  const fieldRows = fields.map(row => [meta.properties.title, linkFormula, ...row]);
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ ready: true, newTables: tables.length, newFields: fields.length })); return; }
  const directory = await mkdtemp(join(tmpdir(), 'pdc-resource-dictionary-'));
  await writeFile(join(directory, 'before.json'), JSON.stringify(before), { mode: 0o600 });
  const tableSheet = before.sheets.find(s => s.properties.title === '表说明').properties;
  const fieldSheet = before.sheets.find(s => s.properties.title === '字段说明').properties;
  const requests = [{ insertDimension: { range: { sheetId: tableSheet.sheetId, dimension: 'ROWS', startIndex: insertAt, endIndex: insertAt + tables.length }, inheritFromBefore: true } }];
  const needed = oldFields.length + fieldRows.length;
  if (needed > fieldSheet.gridProperties.rowCount) requests.push({ appendDimension: { sheetId: fieldSheet.sheetId, dimension: 'ROWS', length: needed - fieldSheet.gridProperties.rowCount } });
  for (const [sheetId, start, end, width] of [[tableSheet.sheetId, insertAt, insertAt + tables.length, 8], [fieldSheet.sheetId, oldFields.length, needed, 11]]) {
    requests.push({ copyPaste: { source: { sheetId, startRowIndex: start - 1, endRowIndex: start, startColumnIndex: 0, endColumnIndex: width }, destination: { sheetId, startRowIndex: start, endRowIndex: end, startColumnIndex: 0, endColumnIndex: width }, pasteType: 'PASTE_FORMAT' } });
    requests.push({ setBasicFilter: { filter: { range: { sheetId, startRowIndex: sheetId === tableSheet.sheetId ? 2 : 0, endRowIndex: end, startColumnIndex: 0, endColumnIndex: width } } } });
  }
  requests.push(write(tableSheet.sheetId, insertAt, tableRows), write(fieldSheet.sheetId, oldFields.length, fieldRows));
  const workbookCount = new Set([...oldTables.slice(3, insertAt).map(r => r[0]), meta.properties.title]).size;
  requests.push(write(tableSheet.sheetId, 0, [['数据库字段说明 · Product Status / Schedule Generator / Roadmap / Resource'], [`核对日期：${new Date().toISOString().slice(0, 10)}｜${workbookCount} 个工作簿｜${insertAt - 3 + tables.length} 张数据表｜${oldFields.length - 1 + fields.length} 个字段（按所属表计数）`]]));
  requests.push({ autoResizeDimensions: { dimensions: { sheetId: tableSheet.sheetId, dimension: 'ROWS', startIndex: insertAt, endIndex: insertAt + tables.length } } }, { autoResizeDimensions: { dimensions: { sheetId: fieldSheet.sheetId, dimension: 'ROWS', startIndex: oldFields.length, endIndex: needed } } });
  await api.spreadsheets.batchUpdate({ spreadsheetId: dictionaryId, requestBody: { requests } }, options);
  const [checkedTables, checkedFields] = await read();
  assert.deepEqual(checkedTables.slice(2, insertAt), oldTables.slice(2, insertAt));
  assert.deepEqual(checkedTables.slice(insertAt + tables.length), oldTables.slice(insertAt));
  assert.deepEqual(checkedFields.slice(0, oldFields.length), oldFields);
  assert.deepEqual(checkedTables.slice(insertAt, insertAt + tables.length), tableRows);
  assert.deepEqual(checkedFields.slice(oldFields.length), fieldRows);
  console.log(JSON.stringify({ verified: true, newTables: tables.length, newFields: fields.length, totalFields: checkedFields.length - 1, existingContentPreserved: true, directory }));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
