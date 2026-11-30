import { MONTH_NAMES } from './constants';
import { formatRoadmapCellProjects, parseRoadmapCellProjects } from './roadmap-projects';

export const ONEPAGE_FIELD_COLUMNS = {
  'Design Team': 'design_team', 'Product Family': 'product_family', Network: 'network_spec', Dimensions: 'dimensions_spec',
  Weight: 'weight_spec', SIM: 'sim_spec', Display: 'display_spec', OS: 'operating_system', Chipset: 'chipset_spec',
  Memory: 'memory_spec', 'Main Camera': 'main_camera_spec', 'Front Camera': 'front_camera_spec', Sound: 'sound_spec',
  WLAN: 'wlan_spec', Bluetooth: 'bluetooth_spec', Sensor: 'sensor_spec', NFC: 'nfc_spec', USB: 'usb_spec',
  Biometrics: 'biometrics_spec', 'Water Proof': 'waterproof_spec', Battery: 'battery_spec', Charging: 'charging_spec',
  CMF: 'cmf_spec', Colors: 'colors_spec',
} as const;
export const ROADMAP_COLUMNS = {
  entries: ['entry_id', 'project_id', 'price', 'launch_month', 'is_cancelled', 'sort_order'],
  prices: ['price', 'sort_order'],
  months: ['launch_month', 'sort_order'],
  projects: ['project_id', 'project_name', ...Object.values(ONEPAGE_FIELD_COLUMNS)],
  skus: ['project_id', 'sku', 'sort_order'],
} as const;
export type RoadmapEntry = { entry_id: string; project_id: string; price: number; launch_month: string; is_cancelled: boolean; sort_order: number };
export type RoadmapProject = { project_id: string; project_name: string } & Record<typeof ONEPAGE_FIELD_COLUMNS[keyof typeof ONEPAGE_FIELD_COLUMNS], string>;
export type RoadmapDatabase = {
  entries: RoadmapEntry[];
  prices: { price: number; sort_order: number }[];
  months: { launch_month: string; sort_order: number }[];
  projects: RoadmapProject[];
  skus: { project_id: string; sku: string; sort_order: number }[];
};
export type RoadmapView = { prices: string[]; months: string[]; cells: Record<string, Record<string, string>> };
export type RoadmapChange =
  | { action: 'setCell'; price: string; month: string; value: string }
  | { action: 'addPrice'; price: string }
  | { action: 'addMonth' | 'deleteMonth'; month: string }
  | { action: 'addYear' | 'deleteYear'; year: string };
export type OnepageChange = { action: 'saveDetails'; project: string; fields: Record<string, string> }
  | { action: 'renameClassification'; column: 'design_team' | 'product_family'; names: string[]; name:string };

const ordered = <T extends { sort_order: number }>(rows: T[]) => [...rows].sort((a, b) => a.sort_order - b.sort_order);
export const roadmapMonth = (value: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error('月份格式应为 YYYY-MM');
  return value;
};
export function roadmapPrice(value: unknown): number {
  const text = String(value ?? '').replaceAll(',', '').trim();
  if (!text || !Number.isFinite(Number(text)) || Number(text) < 0) throw new Error('Price 必须是非负数值');
  return Number(text);
}

export function validateRoadmapDatabase(data: RoadmapDatabase): void {
  const unique = (values: unknown[], name: string) => { if (new Set(values).size !== values.length) throw new Error(`重复的 Roadmap ${name}`); };
  unique(data.entries.map(row => row.entry_id), 'entry_id');
  unique(data.prices.map(row => row.price), 'price');
  unique(data.months.map(row => row.launch_month), 'launch_month');
  unique(data.projects.map(row => row.project_id), 'project_id');
  unique(data.projects.map(row => row.project_name), 'project_name');
  unique(data.skus.map(row => JSON.stringify([row.project_id, row.sku])), 'project SKU');
  for (const row of [...data.entries, ...data.prices, ...data.months, ...data.skus]) {
    if (!Number.isInteger(row.sort_order) || row.sort_order < 0) throw new Error('Invalid Roadmap sort_order');
  }
  for (const row of data.prices) if (typeof row.price !== 'number' || roadmapPrice(row.price) !== row.price) throw new Error('Invalid Roadmap price');
  for (const row of data.months) roadmapMonth(row.launch_month);
  const prices = new Set(data.prices.map(row => row.price)), months = new Set(data.months.map(row => row.launch_month)), projects = new Set(data.projects.map(row => row.project_id));
  for (const row of data.projects) {
    if (!row.project_id || !row.project_name.trim() || /[\r\n]/.test(row.project_name) || Object.values(row).some(value => typeof value !== 'string')) throw new Error('Invalid Onepage project');
  }
  for (const row of data.skus) if (!projects.has(row.project_id) || !row.sku.trim() || /[,\r\n]/.test(row.sku)) throw new Error('Invalid project SKU');
  for (const row of data.entries) {
    if (!row.entry_id || typeof row.is_cancelled !== 'boolean') throw new Error('Invalid Roadmap entry');
    if (!prices.has(row.price) || !months.has(row.launch_month) || !projects.has(row.project_id)) throw new Error('Missing Roadmap project/price/month reference');
  }
}

export function roadmapDatabaseView(data: RoadmapDatabase): RoadmapView {
  validateRoadmapDatabase(data);
  const cells: RoadmapView['cells'] = Object.fromEntries(ordered(data.prices).map(row => [String(row.price), {}]));
  const groups = new Map<string, RoadmapEntry[]>();
  for (const row of ordered(data.entries)) {
    const key = `${row.price}|${row.launch_month}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const names = new Map(data.projects.map(row => [row.project_id, row.project_name]));
  for (const rows of groups.values()) cells[String(rows[0].price)][rows[0].launch_month] = formatRoadmapCellProjects(rows.map(row => ({ project: names.get(row.project_id)!, cancelled: row.is_cancelled })));
  return { prices: ordered(data.prices).map(row => String(row.price)), months: ordered(data.months).map(row => row.launch_month), cells };
}

/** Migration rejects ambiguous axes instead of silently dropping populated cells. */
export function importRoadmapMatrix(rows: unknown[][], makeId: () => string, onepage: unknown[][] = [], projectIds = new Map<string, string>()): RoadmapDatabase {
  const data: RoadmapDatabase = { entries: [], prices: [], months: [], projects: [], skus: [] };
  if (onepage.length) {
    const headers = ['Project', ...Object.keys(ONEPAGE_FIELD_COLUMNS), 'SKU'];
    if (JSON.stringify(onepage[0]) !== JSON.stringify(headers)) throw new Error('Unexpected Onepage headers');
    for (const row of onepage.slice(1).filter(row => row.some(value => String(value ?? '').trim()))) {
      const name = String(row[0] ?? '').trim();
      if (!name || data.projects.some(item => item.project_name === name)) throw new Error('Missing/duplicate Onepage project');
      const project = ensureProject(data, name, () => projectIds.get(name) ?? makeId());
      Object.entries(ONEPAGE_FIELD_COLUMNS).forEach(([, column], i) => { project[column] = String(row[i + 1] ?? '').trim(); });
      splitSkus(String(row[25] ?? '')).forEach((sku, sort_order) => data.skus.push({ project_id: project.project_id, sku, sort_order }));
    }
  }
  const columns = new Map<number, string>(); let year = '';
  for (let col = 1; col < Math.max(rows[0]?.length ?? 0, rows[1]?.length ?? 0); col++) {
    if (String(rows[0]?.[col] ?? '').trim()) year = String(rows[0][col]).trim();
    const name = String(rows[1]?.[col] ?? '').trim(), index = MONTH_NAMES.indexOf(name as typeof MONTH_NAMES[number]);
    if (index < 0 || !year) { if (name) throw new Error('Invalid Roadmap month header'); continue; }
    const month = roadmapMonth(`${year}-${String(index + 1).padStart(2, '0')}`);
    columns.set(col, month); data.months.push({ launch_month: month, sort_order: data.months.length });
  }
  for (const row of rows.slice(2)) {
    if (!row.some(value => value !== '' && value !== null && value !== undefined)) continue;
    const price = roadmapPrice(row[0]); data.prices.push({ price, sort_order: data.prices.length });
    for (let col = 1; col < row.length; col++) {
      if (!String(row[col] ?? '').trim()) continue;
      const month = columns.get(col); if (!month) throw new Error('Roadmap data outside known month columns');
      parseRoadmapCellProjects(row[col]).forEach((item, sort_order) => data.entries.push({ entry_id: makeId(), project_id: ensureProject(data, item.project, () => projectIds.get(item.project) ?? makeId()).project_id, price, launch_month: month, is_cancelled: item.cancelled, sort_order }));
    }
  }
  validateRoadmapDatabase(data); return data;
}

const splitSkus = (text: string) => [...new Set(text.split(',').map(value => value.trim()).filter(Boolean))];
function ensureProject(data: RoadmapDatabase, name: string, makeId: () => string): RoadmapProject {
  let project = data.projects.find(row => row.project_name === name);
  if (!project) {
    project = { project_id: makeId(), project_name: name, ...Object.fromEntries(Object.values(ONEPAGE_FIELD_COLUMNS).map(column => [column, ''])) } as RoadmapProject;
    data.projects.push(project);
  }
  return project;
}
export function onepageDatabaseRows(data: RoadmapDatabase): Record<string, string>[] {
  return data.projects.map(project => ({ Project: project.project_name,
    ...Object.fromEntries(Object.entries(ONEPAGE_FIELD_COLUMNS).map(([label, column]) => [label, project[column]])),
    SKU: ordered(data.skus.filter(row => row.project_id === project.project_id)).map(row => row.sku).join(', '),
  }));
}

export function changeRoadmap(data: RoadmapDatabase, change: RoadmapChange | OnepageChange, makeId: () => string): RoadmapDatabase {
  const next = structuredClone(data);
  if (change.action === 'renameClassification') {
    const names=new Set(change.names.map(s=>s.trim().toLowerCase()));
    for(const project of next.projects)if(names.has(project[change.column].trim().toLowerCase()))project[change.column]=change.name;
    validateRoadmapDatabase(next);return next;
  }
  if (change.action === 'saveDetails') {
    const project = ensureProject(next, change.project.trim(), makeId);
    for (const [label, column] of Object.entries(ONEPAGE_FIELD_COLUMNS)) {
      if (change.fields[label] !== undefined) {
        if (typeof change.fields[label] !== 'string') throw new Error('Project detail values must be text');
        project[column] = change.fields[label].trim();
      }
    }
    if (change.fields.SKU !== undefined) {
      if (typeof change.fields.SKU !== 'string') throw new Error('SKU must be text');
      next.skus = next.skus.filter(row => row.project_id !== project.project_id);
      splitSkus(change.fields.SKU).forEach((sku, sort_order) => next.skus.push({ project_id: project.project_id, sku, sort_order }));
    }
    validateRoadmapDatabase(next); return next;
  }
  const addPrice = (price: number) => {
    next.prices.push({ price, sort_order: 0 }); next.prices.sort((a, b) => b.price - a.price).forEach((row, i) => { row.sort_order = i; });
  };
  const addMonths = (months: string[]) => {
    next.months.push(...months.map(launch_month => ({ launch_month, sort_order: 0 })));
    next.months.sort((a, b) => a.launch_month.localeCompare(b.launch_month)).forEach((row, i) => { row.sort_order = i; });
  };
  if (change.action === 'setCell' || change.action === 'addPrice') {
    const price = roadmapPrice(change.price), exists = next.prices.some(row => row.price === price);
    if (change.action === 'addPrice' && exists) throw new Error(`价格 ${price} 已存在`);
    if (!exists) addPrice(price);
    if (change.action === 'setCell') {
      const month = roadmapMonth(change.month);
      if (!next.months.some(row => row.launch_month === month)) addMonths([month]);
      const old = ordered(next.entries.filter(row => row.price === price && row.launch_month === month));
      next.entries = next.entries.filter(row => row.price !== price || row.launch_month !== month);
      const used = new Set<string>();
      parseRoadmapCellProjects(change.value).forEach((item, sort_order) => {
        const project = ensureProject(next, item.project, makeId);
        const previous = old.find(row => row.project_id === project.project_id && !used.has(row.entry_id));
        const entry_id = previous?.entry_id ?? makeId(); used.add(entry_id);
        next.entries.push({ entry_id, project_id: project.project_id, price, launch_month: month, is_cancelled: item.cancelled, sort_order });
        // Cancel/Restore applies to the project, not just one roadmap placement.
        if (previous && previous.is_cancelled !== item.cancelled) {
          for (const entry of next.entries) if (entry.project_id === project.project_id) entry.is_cancelled = item.cancelled;
        }
      });
    }
  } else {
    let months: string[];
    if ('year' in change) {
      if (!/^\d{4}$/.test(change.year)) throw new Error('年份格式应为 YYYY');
      months = Array.from({ length: 12 }, (_, i) => `${change.year}-${String(i + 1).padStart(2, '0')}`);
    } else months = [roadmapMonth(change.month)];
    const existing = next.months.filter(row => months.includes(row.launch_month));
    if (change.action === 'addMonth' || change.action === 'addYear') {
      if (existing.length) throw new Error('月份或年份已存在');
      addMonths(months);
    } else {
      if (!existing.length) throw new Error('月份或年份不存在');
      next.months = next.months.filter(row => !months.includes(row.launch_month));
      next.entries = next.entries.filter(row => !months.includes(row.launch_month));
    }
  }
  validateRoadmapDatabase(next); return next;
}
