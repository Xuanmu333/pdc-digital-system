import { ISSUE_FIELDS } from './schedule-dashboard';

export type IssueSheet = keyof typeof ISSUE_FIELDS;
export type CustomIssueBlock = { id: string; title: string; body: string; format: string };
export type IssueBlocksConfig = { version: 1; titles: Record<string, string>; hidden: string[]; custom: CustomIssueBlock[]; order: string[] };
export type IssueBlock = { id: string; field?: string; title: string; body: string; format: string };

const emptyConfig = (): IssueBlocksConfig => ({ version: 1, titles: {}, hidden: [], custom: [], order: [] });

export function parseIssueBlocksConfig(value: string, sheet: IssueSheet): IssueBlocksConfig {
  let input: unknown;
  try { input = JSON.parse(value); } catch { return emptyConfig(); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return emptyConfig();
  const source = input as Record<string, unknown>;
  if (source.version !== 1) return emptyConfig();
  const fields: readonly string[] = ISSUE_FIELDS[sheet];
  const rawTitles = source.titles && typeof source.titles === 'object' && !Array.isArray(source.titles) ? source.titles as Record<string, unknown> : {};
  const titles = Object.fromEntries(fields.filter(field => typeof rawTitles[field] === 'string').map(field => [field, rawTitles[field] as string]));
  const custom = (Array.isArray(source.custom) ? source.custom : []).filter((item): item is CustomIssueBlock =>
    item && typeof item === 'object' && typeof item.id === 'string' && item.id.startsWith('custom:')
    && !(sheet === 'HW Issues' && (item.id === 'custom:weekly-schedule' || item.id === 'custom:weekly-risk'))
    && typeof item.title === 'string' && typeof item.body === 'string' && typeof item.format === 'string');
  const ids = new Set([...fields.map(field => `default:${field}`), ...custom.map(item => item.id)]);
  const hidden = (Array.isArray(source.hidden) ? source.hidden : []).filter((id): id is string => typeof id === 'string' && ids.has(id));
  const order = (Array.isArray(source.order) ? source.order : []).filter((id): id is string => typeof id === 'string' && ids.has(id));
  return { version: 1, titles, hidden: [...new Set(hidden)], custom: [...new Map(custom.map(item => [item.id, item])).values()], order: [...new Set(order)] };
}

export function issueBlocks(sheet: IssueSheet, record: Record<string, string>, config: IssueBlocksConfig): IssueBlock[] {
  const defaults = ISSUE_FIELDS[sheet].map(field => ({ id: `default:${field}`, field, title: config.titles[field] ?? field, body: record[field] ?? '', format: record[`${field} Format`] ?? '' }));
  const blocks = [...defaults, ...config.custom.map(({ id, title, body, format }) => ({ id, title, body, format }))]
    .filter(block => !config.hidden.includes(block.id));
  const order = new Map(config.order.map((id, index) => [id, index]));
  return blocks.sort((left, right) => (order.get(left.id) ?? Infinity) - (order.get(right.id) ?? Infinity));
}

export function hasBlankIssueBlockTitle(config: IssueBlocksConfig, sheet: IssueSheet): boolean {
  return issueBlocks(sheet, {}, config).some(block => !block.title.trim());
}
