import { projectNameKey, validateProjectName } from './project-master';
import { isComponentProjectHeader } from './component-standard';

export type ProjectCellChange = { spreadsheetId: string; range: string; before: string | number | boolean; after: string | number | boolean };
export const quoteProjectSheet = (title: string) => `'${title.replaceAll("'", "''")}'`;
export function projectCellAddress(column: number, row: number) {
  let letters = '';
  for (let n = column + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
  return `${letters}${row + 1}`;
}

/** Only identity columns are changed. Issue bodies, notes, metrics and IDs stay untouched. */
export function renameProjectCells(spreadsheetId: string, title: string, rows: unknown[][], columns: string[], oldName: string, newName: string, compact = false): ProjectCellChange[] {
  validateProjectName(newName);
  const headers = (rows[0] ?? []).map(value => String(value).trim().toLowerCase());
  const indexes = columns.map(column => headers.indexOf(column.toLowerCase())).filter(index => index >= 0);
  const matches = (value: unknown) => compact ? projectNameKey(String(value ?? '')) === projectNameKey(oldName) : String(value ?? '').trim() === oldName;
  return rows.slice(1).flatMap((row, i) => indexes.flatMap(column => matches(row[column]) ? [{ spreadsheetId, range: `${quoteProjectSheet(title)}!${projectCellAddress(column, i + 1)}`, before: String(row[column]), after: newName }] : []));
}

export function renameProjectList(value: string, oldName: string, newName: string): string {
  const list: unknown = JSON.parse(value);
  if (!Array.isArray(list) || list.some(item => typeof item !== 'string')) throw new Error('Invalid saved project selection');
  return list.includes(oldName) ? JSON.stringify(list.map(item => item === oldName ? newName : item)) : value;
}

export function renameComponentProjectSettings(field: string, value: string, oldName: string, newName: string): string {
  if (field === 'Overview Default Projects') return renameProjectList(value, oldName, newName);
  const parsed = JSON.parse(value);
  if (field === 'Overview KPI Rules') {
    if (!Array.isArray(parsed)) throw new Error('Invalid component KPI rules');
    const next = parsed.map(rule => isComponentProjectHeader(String(rule.column ?? '')) && rule.value === oldName ? { ...rule, value: newName } : rule);
    return JSON.stringify(next) === JSON.stringify(parsed) ? value : JSON.stringify(next);
  }
  if (field !== 'Card Order') return value;
  const renameKey = (key: string, fields: string[]) => {
    const parts = key.split(' · ');
    return parts.map((part, i) => isComponentProjectHeader(fields[i] ?? '') && part === oldName ? newName : part).join(' · ');
  };
  const entries = Object.entries(parsed).map(([scope, keys]) => {
    const [categoryBy, groupBy, category] = JSON.parse(scope) as [string[], string[], string];
    return [JSON.stringify([categoryBy, groupBy, renameKey(category, categoryBy)]), (keys as string[]).map(key => renameKey(key, groupBy))];
  });
  const next = Object.fromEntries(entries);
  return JSON.stringify(next) === JSON.stringify(parsed) ? value : JSON.stringify(next);
}
