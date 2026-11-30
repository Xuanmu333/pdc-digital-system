import './lib/pdc-maintenance-env.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { google } from 'googleapis';
import nextEnv from '@next/env';
import { COMPONENT_DATABASE_TABLES, COMPONENT_SYSTEM_COLUMNS, componentDatabaseTables, parseComponentDatabase } from '../src/lib/component-database-model.ts';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });

const dictionaryId = '18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo';
const componentId = '1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ';
const names = [...Object.keys(COMPONENT_SYSTEM_COLUMNS), ...Object.values(COMPONENT_DATABASE_TABLES)];
const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
const options = { timeout: 60_000, retry: false };
const linkFormula = `=HYPERLINK("https://docs.google.com/spreadsheets/d/${componentId}/edit","打开工作簿")`;
const maintenance = '系统维护；不要手动修改主键、外键、顺序及计算规则';
const labels = { project_id: '组件项目标识', project_name: '项目名称', roadmap_project_id: 'Roadmap 项目标识', record_id: '记录标识', sort_order: '显示顺序', derived_fields_json: '派生字段规则', schema_version: '数据库结构版本', revision: '编辑版本', category: '组件分类', field_key: '稳定字段名', display_name: '页面字段标题', data_type: '字段类型' };
const settings = {
  category: '设置所属分类；Overview 表示总览设置，其他值为组件分类。',
  group_by: '聚合卡片使用的字段标题数组。', card_fields: '卡片显示字段的标题数组。', group_name: '保留旧设置字段，当前页面不使用。',
  category_by: '分类分组使用的字段标题数组。', detail_group_by: '明细聚合使用的字段标题数组。', detail_metric: '明细统计方式，count 或页面支持的指标类型。', detail_metric_field: '明细统计所用字段标题；未指定可空。',
  overview_card_fields: '各组件在总览卡片中展示的字段配置。', overview_kpi_rules: '总览 KPI 规则与过滤条件。', overview_card_title_fields: '各组件总览卡片标题字段。',
  overview_default_projects: '默认选中项目名称列表；项目全局改名时同步更新。', overview_default_filters: '默认设计团队、产品系列及年份筛选配置。',
  card_order: '按分组定义保存的卡片顺序；不是数据库记录的主键。', overview_standard_value_colors: 'Standard or Special 各取值的背景色和文字颜色。',
  excluded_values_json: '按组件保存的卡片排除规则：字段及其排除值；不删除或隐藏 Details 原始记录。',
};
const common = { standard_name: '标准件名称', standard_or_special: '标准件或特殊件分类，保留原取值；用于聚合及颜色标识', por_exit_project: '项目 POR Exit 日期或历史日期描述，不是项目外键', por_exit: 'POR Exit 日期或历史描述', project_owner: '项目负责人', manufacturer: '供应商或制造商名称', manufacturer_2: '第二个供应商字段；与第一列内容不同，保留独立数据', source: '来源信息', part_name: '零件名称', moto_p_n: 'Motorola 料号', moto_pn: 'Motorola 料号', mep: 'MEP 标识', generation: '版本年代', fiscal_year: '年代', product_family: '产品系列', size: '尺寸规格', capacity: '电池容量规格', why_using_special: '使用特殊件的原因', why_using_special_display: '使用特殊屏幕的原因', connector_quantity: '连接器数量', display_size: '显示屏尺寸', turn_count: '线圈匝数' };
const write = (sheetId, rowIndex, rows) => ({ updateCells: { start: { sheetId, rowIndex, columnIndex: 0 }, rows: rows.map(row => ({ values: row.map(v => ({ userEnteredValue: v === linkFormula ? { formulaValue: v } : { stringValue: v } })) })), fields: 'userEnteredValue' } });
async function main() {
  const before = (await api.spreadsheets.get({ spreadsheetId: dictionaryId, includeGridData: true }, options)).data;
  const read = async () => (await api.spreadsheets.values.batchGet({ spreadsheetId: dictionaryId, ranges: ['表说明', '字段说明'], valueRenderOption: 'FORMULA' }, options)).data.valueRanges.map(r => r.values);
  const [oldTables, oldFields] = await read();
  assert.equal(oldTables[2][0], 'Workbook 名称'); assert.equal(oldFields[0][3], '字段名');
  assert.ok(!oldFields.some(r => r[2]?.startsWith('component_')), 'Components explanations already exist; do not append twice');
  const insertAt = oldTables.findIndex(r => r[0] === '使用约定'); assert.ok(insertAt > 3);
  const metadata = (await api.spreadsheets.get({ spreadsheetId: componentId, fields: 'properties.title,sheets.properties' }, options)).data;
  const values = (await api.spreadsheets.values.batchGet({ spreadsheetId: componentId, ranges: names.map(n => `'${n}'`), valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data.valueRanges;
  const db = parseComponentDatabase(Object.fromEntries(names.map((n, i) => [n, values[i].values])));
  const headers = componentDatabaseTables(db), fields = [], tables = [];
  const add = (table, key, label, type, sql, meaning, relation = '—', nullable = '不可空', owner = maintenance) => fields.push([table, key, label, type, sql, meaning, relation, nullable, owner]);
  add('component_meta', 'schema_version', labels.schema_version, '文本', 'TEXT', '当前 normalized-v1；不支持的版本阻止读取，不回退旧表。', '单行约束');
  add('component_meta', 'revision', labels.revision, '文本 UUID', 'UUID', '每次成功保存更新；保存时检查旧版本，防止覆盖其他人的修改。');
  add('component_projects', 'project_id', labels.project_id, '文本 UUID', 'UUID', '组件项目稳定身份；项目改名不更换 ID。', '主键');
  add('component_projects', 'project_name', labels.project_name, '文本', 'TEXT', '集中保存原项目名称。历史拼写保留独立 ID；全局改名后显示名称允许相同。');
  add('component_projects', 'roadmap_project_id', labels.roadmap_project_id, '文本 UUID 或空白', 'UUID NULL', '可选关联 Roadmap 工作簿 Onepage.project_id；无唯一匹配的历史名称保留空白，不猜测归属。', '外键 Roadmap / Onepage.project_id', '允许空白，迁移 SQL 时转 NULL');
  for (const key of COMPONENT_SYSTEM_COLUMNS.component_fields) add('component_fields', key, labels[key], key === 'sort_order' ? '非负整数' : '文本', key === 'sort_order' ? 'INTEGER' : 'TEXT', ({ category: '组件分类，对应一张组件记录表。', field_key: 'SQL 安全的稳定字段名；改页面标题或顺序不改变此键。', display_name: '原页面表头；重复标题可以对应不同稳定字段。', data_type: 'text / number / boolean / project；project 表示组件项目外键。', sort_order: '从 0 开始的连续字段显示顺序，与物理列位置分离。' })[key], ['category', 'field_key'].includes(key) ? '联合主键 (category,field_key)' : '—');
  for (const key of COMPONENT_SYSTEM_COLUMNS.component_settings) {
    const json = !['category', 'group_name', 'detail_metric', 'detail_metric_field'].includes(key);
    add('component_settings', key, key, json ? 'JSON 文本或空白' : '文本或空白', json ? 'JSONB NULL' : 'TEXT', settings[key], key === 'category' ? '主键' : '—', key === 'category' ? '不可空' : '允许空白；保持现有默认值逻辑', '通过 Components 设置界面维护；JSON 仅用于展示配置，不存业务记录');
  }
  const systemTables = {
    component_meta: ['结构及编辑版本', '全库一行控制信息', '单行约束', '所有组件保存请求检查 revision', '用于版本检查和防止旧页面覆盖新保存。'],
    component_projects: ['组件项目主表', '一个原始项目身份', 'project_id', '各组件表 project_id 引用；可选关联 Onepage', '原名称保留，不把未匹配名称擅自新增到 Roadmap。'],
    component_fields: ['组件字段定义', '一个组件分类的一个字段', '(category,field_key)', 'field_key 对应组件表中的命名列', '显示名和显示顺序可修改，稳定字段名不变。'],
    component_settings: ['组件页面展示配置', '一个分类或 Overview 的配置', 'category', '聚合、筛选、颜色和卡片顺序引用现有标题', '仅列表和映射使用 JSON；业务数据存储为独立命名列。'],
  };
  for (const [table, content] of Object.entries(systemTables)) tables.push([table, ...content]);
  for (const [category, table] of Object.entries(COMPONENT_DATABASE_TABLES)) {
    tables.push([table, `${category} 组件记录`, '一条原始组件记录', 'record_id', 'project_id / product_project_id → component_projects.project_id', category === 'Camera' ? '两列 Standard or Special 已合并，非空值保留；245 条原始记录不合并。' : '命名字段、真实数值及布尔值；保留空白，不使用复选框或表格公式。']);
    add(table, 'record_id', labels.record_id, '文本 UUID', 'UUID', '稳定记录主键；编辑、排序和项目改名均不重建。', '主键');
    add(table, 'sort_order', labels.sort_order, '非负整数', 'INTEGER', '该分类原始记录顺序；不是业务主键。', '同表唯一');
    add(table, 'derived_fields_json', labels.derived_fields_json, 'JSON 文本', 'JSONB', '字段名到计算规则的映射，通常 {}。project_fiscal_year 从关联项目名计算 FY；project_name 复制关联项目名。计算字段存储空白，应用读取时计算；明确编辑后移除该字段规则并存入手填值。');
    for (const f of db.fields.filter(f => f.category === category).sort((a, b) => a.sort_order - b.sort_order)) {
      const isProject = f.data_type === 'project';
      let meaning = isProject ? '引用 component_projects.project_id；页面显示关联项目名，不把项目名重复存入每条记录。' : `${common[f.field_key] ?? `${category} 的 ${f.display_name.replaceAll('\n', ' ')} 规格或描述`}。`;
      if (category === 'Camera' && f.field_key === 'standard_or_special') meaning += '合并原两列，同一行取非空值，非空冲突阻止迁移。';
      if (category === 'Camera' && f.field_key === 'part_name') meaning += '原第 32 行 #N/A 作为历史异常文本保留，未猜测替换。';
      if (category === 'Audio' && f.field_key === 'product_project_id') meaning += '部分历史记录通过 project_name 规则计算，详见 derived_fields_json。';
      if (category === 'Battery' && f.field_key === 'fiscal_year') meaning += '历史公式改为 project_fiscal_year 应用计算规则。';
      if (!isProject && f.data_type === 'text') meaning += '保留原文本、单位和容差，不擅自转换。';
      add(table, f.field_key, f.display_name, isProject ? '文本 UUID 或空白' : f.data_type === 'number' ? '数值或空白' : f.data_type === 'boolean' ? '真实布尔值或空白' : '文本或空白', isProject ? 'UUID NULL' : f.data_type === 'number' ? 'NUMERIC NULL' : f.data_type === 'boolean' ? 'BOOLEAN NULL' : 'TEXT NULL', meaning, isProject ? '外键 component_projects.project_id' : '—', '空白表示未填写；未来转 NULL。0 和 FALSE 不等于空白', '通过 Components 页面编辑；不修改稳定字段名');
    }
  }
  for (const name of names) assert.deepEqual(fields.filter(f => f[0] === name).map(f => f[1]), headers[name][0]);
  assert.equal(db.fields.filter(f => f.category === 'Camera' && f.field_key.startsWith('standard_or_special')).length, 1);
  const tableRows = tables.map(row => [metadata.properties.title, linkFormula, ...row]);
  const fieldRows = fields.map(row => [metadata.properties.title, linkFormula, ...row]);
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ ready: true, newTables: tables.length, newFields: fields.length })); return; }
  const directory = await mkdtemp(join(tmpdir(), 'pdc-component-dictionary-'));
  await writeFile(join(directory, 'before.json'), JSON.stringify(before), { mode: 0o600 });
  const tableSheet = before.sheets.find(s => s.properties.title === '表说明').properties;
  const fieldSheet = before.sheets.find(s => s.properties.title === '字段说明').properties;
  const needed = oldFields.length + fieldRows.length;
  const requests = [{ insertDimension: { range: { sheetId: tableSheet.sheetId, dimension: 'ROWS', startIndex: insertAt, endIndex: insertAt + tables.length }, inheritFromBefore: true } }];
  if (needed > fieldSheet.gridProperties.rowCount) requests.push({ appendDimension: { sheetId: fieldSheet.sheetId, dimension: 'ROWS', length: needed - fieldSheet.gridProperties.rowCount } });
  for (const [sheetId, start, end, width] of [[tableSheet.sheetId, insertAt, insertAt + tables.length, 8], [fieldSheet.sheetId, oldFields.length, needed, 11]]) {
    requests.push({ copyPaste: { source: { sheetId, startRowIndex: start - 1, endRowIndex: start, startColumnIndex: 0, endColumnIndex: width }, destination: { sheetId, startRowIndex: start, endRowIndex: end, startColumnIndex: 0, endColumnIndex: width }, pasteType: 'PASTE_FORMAT' } });
    requests.push({ setBasicFilter: { filter: { range: { sheetId, startRowIndex: sheetId === tableSheet.sheetId ? 2 : 0, endRowIndex: end, startColumnIndex: 0, endColumnIndex: width } } } });
  }
  requests.push(write(tableSheet.sheetId, insertAt, tableRows), write(fieldSheet.sheetId, oldFields.length, fieldRows));
  for (const [sheetId, startIndex, endIndex] of [[tableSheet.sheetId, insertAt, insertAt + tables.length], [fieldSheet.sheetId, oldFields.length, needed]]) requests.push({ autoResizeDimensions: { dimensions: { sheetId, dimension: 'ROWS', startIndex, endIndex } } });
  const workbookCount = new Set([...oldTables.slice(3, insertAt).map(r => r[0]), metadata.properties.title]).size;
  requests.push(write(tableSheet.sheetId, 0, [['数据库字段说明'], [`核对日期：${new Date().toISOString().slice(0, 10)}｜${workbookCount} 个工作簿｜${insertAt - 3 + tables.length} 张数据表｜${needed - 1} 个字段（按所属表计数）`]]));
  // Check again immediately before writing; preserve all existing dictionary entries.
  assert.deepEqual(await read(), [oldTables, oldFields]);
  await api.spreadsheets.batchUpdate({ spreadsheetId: dictionaryId, requestBody: { requests } }, options);
  const [checkedTables, checkedFields] = await read();
  assert.deepEqual(checkedTables.slice(2, insertAt), oldTables.slice(2, insertAt));
  assert.deepEqual(checkedTables.slice(insertAt + tables.length), oldTables.slice(insertAt));
  assert.deepEqual(checkedFields.slice(0, oldFields.length), oldFields);
  assert.deepEqual(checkedTables.slice(insertAt, insertAt + tables.length), tableRows);
  assert.deepEqual(checkedFields.slice(oldFields.length), fieldRows);
  console.log(JSON.stringify({ verified: true, newTables: tables.length, newFields: fields.length, totalFields: needed - 1, existingContentPreserved: true, directory }));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
