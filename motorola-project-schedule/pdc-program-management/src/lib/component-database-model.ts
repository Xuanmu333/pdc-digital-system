// Storage schema is independent of display headers and row/column positions.
export type ComponentValue = string | number | boolean;
export type ComponentRecord = Record<string, ComponentValue>;
export const COMPONENT_DATABASE_VERSION = 'normalized-v1';
export const COMPONENT_DATABASE_TABLES: Record<string, string> = {
  Display: 'component_display', Camera: 'component_camera', Battery: 'component_battery',
  Charger: 'component_charger', FPS: 'component_fps', Sensor: 'component_sensor', Audio: 'component_audio',
  Connector: 'component_connector', Platform: 'component_platform', Memory: 'component_memory',
  'Wireless Charger SYS': 'component_wireless_charger',
};
export const COMPONENT_SYSTEM_COLUMNS = {
  component_meta: ['schema_version', 'revision'],
  component_projects: ['project_id', 'project_name', 'roadmap_project_id'],
  component_fields: ['category', 'field_key', 'display_name', 'data_type', 'sort_order'],
  component_settings: ['category', 'group_by', 'card_fields', 'group_name', 'category_by', 'detail_group_by', 'detail_metric', 'detail_metric_field', 'overview_card_fields', 'overview_kpi_rules', 'overview_card_title_fields', 'overview_default_projects', 'overview_default_filters', 'card_order', 'overview_standard_value_colors', 'excluded_values_json'],
} as const;
export const COMPONENT_RECORD_COLUMNS = ['record_id', 'sort_order', 'derived_fields_json'];
export type ComponentField = { category: string; field_key: string; display_name: string; data_type: 'text' | 'number' | 'boolean' | 'project'; sort_order: number };
export type ComponentProject = { project_id: string; project_name: string; roadmap_project_id: string };
export type ComponentDatabase = {
  revision: string;
  projects: ComponentProject[];
  fields: ComponentField[];
  settings: ComponentRecord[];
  records: Record<string, ComponentRecord[]>;
};
export const componentFields = (db: ComponentDatabase, category: string) => db.fields.filter(f => f.category === category).sort((a, b) => a.sort_order - b.sort_order);
const fail = (message: string): never => { throw new Error(`Components 数据库：${message}`); };
export function derivedFields(row: ComponentRecord): Record<string, 'project_fiscal_year' | 'project_name'> {
  const value = JSON.parse(String(row.derived_fields_json || '{}'));
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some(rule => rule !== 'project_fiscal_year' && rule !== 'project_name')) fail('无效的计算规则');
  return value;
}
export function validateComponentDatabase(db: ComponentDatabase) {
  if (!db.revision) fail('缺少版本号');
  const projects = new Set<string>();
  for (const p of db.projects) {
    if (!p.project_id || !p.project_name.trim() || projects.has(p.project_id)) fail('项目主键重复或名称为空');
    projects.add(p.project_id);
  }
  const ids = new Set<string>();
  for (const category of Object.keys(COMPONENT_DATABASE_TABLES)) {
    const fields = componentFields(db, category), keys = fields.map(f => f.field_key);
    if (new Set(keys).size !== keys.length) fail(`${category} 字段键重复`);
    fields.forEach((f, i) => {
      if (!/^[a-z][a-z0-9_]*$/.test(f.field_key) || COMPONENT_RECORD_COLUMNS.includes(f.field_key) || !f.display_name.trim() || f.sort_order !== i || !['text', 'number', 'boolean', 'project'].includes(f.data_type)) fail(`${category} 字段定义无效`);
    });
    if (!db.records[category]) fail(`缺少 ${category}`);
    const positions = new Set<number>();
    for (const row of db.records[category]) {
      if (!row.record_id || ids.has(String(row.record_id))) fail('记录主键重复/为空');
      ids.add(String(row.record_id));
      if (!Number.isInteger(row.sort_order) || Number(row.sort_order) < 0 || positions.has(Number(row.sort_order))) fail('记录顺序无效');
      positions.add(Number(row.sort_order));
      const rules = derivedFields(row);
      if (Object.keys(rules).some(key => !keys.includes(key))) fail('计算规则指向不存在的字段');
      if (Object.keys(row).some(key => !COMPONENT_RECORD_COLUMNS.includes(key) && !keys.includes(key))) fail('记录含未定义字段');
      for (const f of fields) {
        const value = row[f.field_key] ?? '';
        if (rules[f.field_key]) { if (value !== '') fail('计算字段不能同时存储手填值'); continue; }
        if (value === '') continue;
        if (f.data_type === 'project' && !projects.has(String(value))) fail('项目外键不存在');
        if (f.data_type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) fail(`${category}.${f.field_key} 不是数值`);
        if (f.data_type === 'boolean' && typeof value !== 'boolean') fail(`${category}.${f.field_key} 不是布尔值`);
        if (f.data_type === 'text' && typeof value !== 'string') fail(`${category}.${f.field_key} 不是文本`);
      }
    }
  }
  if (db.fields.some(f => !COMPONENT_DATABASE_TABLES[f.category])) fail('未知的组件类型');
  const settings = db.settings.map(row => String(row.category));
  if (new Set(settings).size !== settings.length) fail('设置重复');
}

export function componentTableView(db: ComponentDatabase, category: string) {
  const fields = componentFields(db, category), projects = new Map(db.projects.map(p => [p.project_id, p.project_name]));
  const rows = [...db.records[category]].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  return { headers: fields.map(f => f.display_name), rows: rows.map(row => {
    const rules = derivedFields(row), projectField = fields.find(f => f.field_key === 'project_id') ?? fields.find(f => f.data_type === 'project');
    const name = projects.get(String(row[projectField?.field_key ?? ''])) ?? '';
    return fields.map(f => {
      if (rules[f.field_key] === 'project_name') return name;
      if (rules[f.field_key] === 'project_fiscal_year') return name.includes('_') ? `FY${name.split('_')[1]}` : '#REF!';
      const value = row[f.field_key] ?? '';
      return f.data_type === 'project' ? projects.get(String(value)) ?? '' : typeof value === 'boolean' ? String(value).toUpperCase() : String(value);
    });
  }) };
}

export function componentDatabaseTables(db: ComponentDatabase): Record<string, ComponentValue[][]> {
  validateComponentDatabase(db);
  const table = (headers: readonly string[], rows: object[]) => [Array.from(headers), ...rows.map(row => headers.map(key => (row as ComponentRecord)[key] ?? ''))];
  return {
    component_meta: [Array.from(COMPONENT_SYSTEM_COLUMNS.component_meta), [COMPONENT_DATABASE_VERSION, db.revision]],
    component_projects: table(COMPONENT_SYSTEM_COLUMNS.component_projects, db.projects),
    component_fields: table(COMPONENT_SYSTEM_COLUMNS.component_fields, db.fields),
    component_settings: table(COMPONENT_SYSTEM_COLUMNS.component_settings, db.settings),
    ...Object.fromEntries(Object.entries(COMPONENT_DATABASE_TABLES).map(([category, name]) => [name, table([...COMPONENT_RECORD_COLUMNS, ...componentFields(db, category).map(f => f.field_key)], db.records[category])])),
  };
}

export function parseComponentDatabase(tables: Record<string, unknown[][]>): ComponentDatabase {
  const parse = (name: string, headers: readonly string[]) => {
    const rows = tables[name];
    const oldSettings = name === 'component_settings' && JSON.stringify(rows?.[0]) === JSON.stringify(headers.slice(0, -1)) && rows.slice(1).every(row => row.length < headers.length);
    if (!rows || (!oldSettings && JSON.stringify(rows[0]) !== JSON.stringify(headers))) fail(`${name} 表头不匹配；不会回退到旧表`);
    return rows.slice(1).filter(row => row.some(v => v !== '' && v != null)).map(row => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? '']))) as ComponentRecord[];
  };
  const meta = parse('component_meta', COMPONENT_SYSTEM_COLUMNS.component_meta);
  if (meta.length !== 1 || meta[0].schema_version !== COMPONENT_DATABASE_VERSION) fail('不支持的数据库版本');
  const db: ComponentDatabase = { revision: String(meta[0].revision), projects: parse('component_projects', COMPONENT_SYSTEM_COLUMNS.component_projects) as ComponentProject[], fields: parse('component_fields', COMPONENT_SYSTEM_COLUMNS.component_fields) as ComponentField[], settings: parse('component_settings', COMPONENT_SYSTEM_COLUMNS.component_settings), records: {} };
  for (const [category, table] of Object.entries(COMPONENT_DATABASE_TABLES)) db.records[category] = parse(table, [...COMPONENT_RECORD_COLUMNS, ...componentFields(db, category).map(f => f.field_key)]);
  validateComponentDatabase(db);
  return db;
}
