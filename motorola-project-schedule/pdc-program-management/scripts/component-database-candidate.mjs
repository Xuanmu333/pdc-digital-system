import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPONENT_DATABASE_TABLES, COMPONENT_SYSTEM_COLUMNS, componentTableView, validateComponentDatabase } from '../src/lib/component-database-model.ts';

const translated = { '版本年代': 'generation', '年代': 'fiscal_year', '分辨率Resolution': 'resolution', '是否标准件': 'is_standard_description', '线材类型': 'wire_type', '线材线径': 'wire_diameter', '匝数': 'turn_count', '线圈直径-内径': 'coil_inner_diameter', '线圈直径-外径': 'coil_outer_diameter', '尺寸(W x L)': 'dimensions', '料号': 'part_number', '层数': 'layer_count', '单层纳米晶厚度': 'nanocrystalline_layer_thickness', '屏蔽层总厚度': 'shield_total_thickness', '典型厚度': 'typical_thickness', 'max厚度': 'max_thickness', '感值': 'inductance' };
export function fieldKey(label, used) {
  let key = translated[label] ?? label.toLowerCase().replaceAll('specail', 'special').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!key || !/^[a-z]/.test(key)) key = `field_${key || used.size + 1}`;
  const base = key;
  let suffix = 2;
  while (used.has(key)) key = `${base}_${suffix++}`;
  used.add(key);
  return key;
}
const compact = value => value.trim().toLowerCase().replace(/[\s_-]+/g, '');
export function mergeCameraStandardView(view) {
  const columns = view.headers.flatMap((h, i) => compact(h) === 'standardorspecial' ? [i] : []);
  assert.equal(columns.length, 2, 'Expected exactly two Camera Standard or Special columns');
  const [first, second] = columns;
  const rows = view.rows.map((row, i) => {
    assert.ok(!row[first] || !row[second] || row[first] === row[second], `Camera Standard or Special conflict at row ${i + 2}`);
    const merged = [...row]; merged[first] = row[first] || row[second]; merged.splice(second, 1); return merged;
  });
  return { ...view, headers: view.headers.filter((_, i) => i !== second), rows };
}
export function makeComponentCandidate(workbook, roadmapProjects = []) {
  const db = { revision: randomUUID(), projects: [], fields: [], settings: [], records: {} };
  const expectedViews = {}, issues = [], sources = {};
  const project = name => {
    if (!name) return '';
    let p = db.projects.find(p => p.project_name === name);
    if (!p) {
      const matches = roadmapProjects.filter(p => compact(p.project_name) === compact(name));
      p = { project_id: randomUUID(), project_name: name, roadmap_project_id: matches.length === 1 ? matches[0].project_id : '' };
      db.projects.push(p);
    }
    return p.project_id;
  };
  for (const category of Object.keys(COMPONENT_DATABASE_TABLES)) {
    const sheet = workbook.sheets.find(s => s.properties.title === category);
    assert.ok(sheet, `Missing source ${category}`);
    const grid = sheet.data?.[0]?.rowData ?? [];
    const matrix = grid.map(row => (row.values ?? []).map(c => c.formattedValue ?? ''));
    while (matrix.length && matrix.at(-1).every(v => !v.trim())) matrix.pop();
    let width = Math.max(0, ...matrix.map(r => r.length));
    while (width && matrix.every(r => !(r[width - 1] ?? '').trim())) width--;
    const headers = Array.from({ length: width }, (_, i) => (matrix[0]?.[i] ?? '').trim());
    assert.ok(headers.every(Boolean), `${category}: blank header with data`);
    expectedViews[category] = { headers, rows: matrix.slice(1).map(r => headers.map((_, i) => r[i] ?? '')) };
    sources[category] = { sheetId: sheet.properties.sheetId, mergedRanges: sheet.merges ?? [] };
    const used = new Set(['record_id', 'sort_order', 'derived_fields_json']);
    const fields = headers.map((label, column) => {
      const isProject = label === 'Project' || label === 'Product Name';
      const key = fieldKey(isProject ? label === 'Project' ? 'project_id' : 'product_project_id' : label, used);
      const nonblank = expectedViews[category].rows.map(r => r[column]).filter(v => v !== '');
      // Numeric-looking part numbers and dimension/tolerance descriptions remain text.
      const numeric = ['Display size', 'Connector quantity', '匝数', '层数'].includes(label) && nonblank.length > 0 && nonblank.every(v => Number.isFinite(Number(v)) && String(Number(v)) === v);
      const boolean = nonblank.length > 0 && grid.slice(1, matrix.length).every(r => !r.values?.[column]?.formattedValue || typeof r.values[column].effectiveValue?.boolValue === 'boolean');
      return { category, field_key: key, display_name: label, data_type: isProject ? 'project' : numeric ? 'number' : boolean ? 'boolean' : 'text', sort_order: column };
    });
    db.fields.push(...fields);
    db.records[category] = expectedViews[category].rows.map((values, rowIndex) => {
      const record = { record_id: randomUUID(), sort_order: rowIndex, derived_fields_json: '{}' }, rules = {};
      fields.forEach((f, column) => {
        const cell = grid[rowIndex + 1]?.values?.[column], formula = cell?.userEnteredValue?.formulaValue, value = values[column];
        if (cell?.effectiveValue?.errorValue) issues.push({ category, row: rowIndex + 2, field: f.field_key, error: value });
        if (formula) {
          if (category === 'Battery' && formula === `="FY"&INDEX(SPLIT(A${rowIndex + 2},"_"),2)`) rules[f.field_key] = 'project_fiscal_year';
          else if (category === 'Audio' && formula === `=A${rowIndex + 2}`) rules[f.field_key] = 'project_name';
          else throw new Error(`Unsupported formula at ${category} row ${rowIndex + 2}, field ${f.field_key}`);
          record[f.field_key] = '';
        } else record[f.field_key] = f.data_type === 'project' ? project(value) : value === '' ? '' : f.data_type === 'number' ? Number(value) : f.data_type === 'boolean' ? cell.effectiveValue.boolValue : value;
      });
      record.derived_fields_json = JSON.stringify(rules);
      return record;
    });
  }
  const cameraFields = db.fields.filter(f => f.category === 'Camera');
  const duplicateFields = cameraFields.filter(f => compact(f.display_name) === 'standardorspecial');
  expectedViews.Camera = mergeCameraStandardView(expectedViews.Camera);
  const [first, second] = duplicateFields;
  db.records.Camera.forEach(row => { row[first.field_key] = row[first.field_key] || row[second.field_key]; delete row[second.field_key]; });
  db.fields = db.fields.filter(f => f !== second);
  db.fields.filter(f => f.category === 'Camera').forEach((f, i) => { f.sort_order = i; });
  const settings = workbook.sheets.find(s => s.properties.title === 'Component Settings');
  db.settings = (settings?.data?.[0]?.rowData ?? []).slice(1).filter(r => r.values?.[0]?.formattedValue).map(r => Object.fromEntries(COMPONENT_SYSTEM_COLUMNS.component_settings.map((h, i) => [h, r.values?.[i]?.formattedValue ?? ''])));
  validateComponentDatabase(db);
  for (const category of Object.keys(COMPONENT_DATABASE_TABLES)) assert.deepEqual(componentTableView(db, category), expectedViews[category], `Round-trip mismatch: ${category}`);
  return { db, expectedViews, issues, sources };
}
