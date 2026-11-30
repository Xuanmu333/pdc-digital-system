import type { JSONContent } from '@tiptap/core';

export const ISSUE_COLORS = [
  '#111111', '#3F3F46', '#71717A', '#A1A1AA', '#D4D4D8', '#F4F4F5', '#FFFFFF',
  '#B42318', '#DC2626', '#F97316', '#F59E0B', '#A3E635', '#22C55E', '#2DD4BF', '#38BDF8', '#2563EB', '#4F46E5', '#7C3AED', '#C026D3',
  '#7F1D1D', '#9A3412', '#854D0E', '#3F6212', '#166534', '#115E59', '#075985', '#1E3A8A', '#312E81', '#581C87', '#701A75',
  '#FCA5A5', '#FDBA74', '#FDE68A', '#BEF264', '#86EFAC', '#99F6E4', '#7DD3FC', '#93C5FD', '#A5B4FC', '#C4B5FD', '#F0ABFC',
  '#9F1239', '#C2410C', '#A16207', '#4D7C0F', '#15803D', '#0F766E', '#0369A1', '#1D4ED8', '#4338CA', '#6D28D9', '#A21CAF',
];
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
export const ISSUE_RISK_COLORS = { 'Low-Risk': '#1D7248', 'Mid-Risk': '#8F6600', 'High-Risk': '#B6333B' } as const;
export type IssueRisk = keyof typeof ISSUE_RISK_COLORS;
function readFormat(value: string): Record<string, unknown> {
  try { return record(JSON.parse(value)); } catch { return {}; }
}
export function issueBlockRisk(formatValue: string): IssueRisk | null {
  const risk = readFormat(formatValue).blockRisk;
  return typeof risk === 'string' && Object.hasOwn(ISSUE_RISK_COLORS, risk) ? risk as IssueRisk : null;
}
export function withIssueBlockRisk(formatValue: string, risk: IssueRisk | null): string {
  const format = readFormat(formatValue);
  if (risk) format.blockRisk = risk;
  else delete format.blockRisk;
  return Object.keys(format).length ? JSON.stringify(format) : '';
}
const colorValue = (value: unknown) => typeof value === 'string' && /^(#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(value) ? value : undefined;
function sizeValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d+(?:\.\d+)?)(px|pt|em|rem|%)$/.exec(value.trim());
  if (!match) return undefined;
  const size = Number(match[1]), unit = match[2];
  const valid = unit === 'px' ? size >= 8 && size <= 72
    : unit === 'pt' ? size >= 6 && size <= 54
      : unit === '%' ? size >= 50 && size <= 400 : size >= 0.5 && size <= 4;
  return valid ? value.trim() : undefined;
}

export function issueLink(value: string, addProtocol = true): string | null {
  const input = value.trim();
  if (!input || /[\u0000-\u0020]/.test(input)) return null;
  const href = addProtocol && !/^[a-z][\w+.-]*:/i.test(input) ? `https://${input}` : input;
  try { return ['http:', 'https:', 'mailto:'].includes(new URL(href).protocol) ? href : null; } catch { return null; }
}

function cleanMarks(value: unknown): NonNullable<JSONContent['marks']> {
  const marks: NonNullable<JSONContent['marks']> = [];
  for (const input of Array.isArray(value) ? value : []) {
    const mark = record(input), attrs = record(mark.attrs);
    if (mark.type === 'bold') marks.push({ type: 'bold' });
    if (['italic', 'underline', 'strike'].includes(String(mark.type))) marks.push({ type: String(mark.type) });
    if (mark.type === 'link' && typeof attrs.href === 'string') {
      const href = issueLink(attrs.href, false);
      if (href) marks.push({ type: 'link', attrs: { href } });
    }
    if (mark.type === 'textStyle') {
      const color = colorValue(attrs.color), fontSize = sizeValue(attrs.fontSize);
      if (color || fontSize) marks.push({ type: 'textStyle', attrs: { ...(color ? { color } : {}), ...(fontSize ? { fontSize } : {}) } });
    }
  }
  return [...new Map(marks.map(mark => [mark.type, mark])).values()].sort((a, b) => a.type.localeCompare(b.type));
}

function cleanNode(value: unknown, depth = 0): JSONContent | null {
  if (depth > 24) return null;
  const node = record(value), type = node.type;
  if (type === 'text' && typeof node.text === 'string' && node.text) {
    const marks = cleanMarks(node.marks);
    return { type, text: node.text, ...(marks.length ? { marks } : {}) };
  }
  if (type === 'hardBreak') return { type };
  if (!['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem'].includes(String(type))) return null;
  const children = (Array.isArray(node.content) ? node.content : []).flatMap(child => { const clean = cleanNode(child, depth + 1); return clean ? [clean] : []; });
  const allowed = type === 'paragraph' || type === 'heading' ? ['text', 'hardBreak'] : type === 'bulletList' || type === 'orderedList' ? ['listItem'] : ['paragraph', 'heading', 'bulletList', 'orderedList'];
  const content = children.filter(child => allowed.includes(child.type!));
  if ((type === 'bulletList' || type === 'orderedList') && !content.length) return null;
  if (type === 'doc' && !content.length || type === 'listItem' && content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
  const start = record(node.attrs).start;
  const level = record(node.attrs).level;
  return { type: String(type), ...(type === 'orderedList' ? { attrs: { start: typeof start === 'number' && Number.isInteger(start) && start > 0 ? start : 1 } } : {}), ...(type === 'heading' ? { attrs: { level: typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6 ? level : 3 } } : {}), ...(content.length ? { content } : {}) };
}

export function cleanIssueDocument(value: unknown): JSONContent {
  const doc = cleanNode(value);
  return doc?.type === 'doc' ? doc : { type: 'doc', content: [{ type: 'paragraph' }] };
}

export function issuePlainText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(issuePlainText).join(node.type === 'paragraph' || node.type === 'heading' ? '' : '\n');
}

/** Project Status has a fixed outline; the underlying legacy/report reader stays lossless. */
export const MAX_ISSUE_LEVEL = 3;
export function statusBulletDocument(doc: JSONContent): JSONContent {
  const root: JSONContent = { type: 'bulletList', content: [] };
  const lists = [root];
  function add(level: number, inline: JSONContent[]) {
    const depth = Math.min(level, MAX_ISSUE_LEVEL, lists.length + 1);
    if (depth > lists.length) {
      const parent = lists.at(-1)!.content!.at(-1)!;
      const nested: JSONContent = { type: 'bulletList', content: [] };
      parent.content!.push(nested); lists.push(nested);
    }
    lists.length = depth;
    lists[depth-1].content!.push({type:'listItem',content:[{type:'paragraph',...(inline.length ? {content:inline} : {})}]});
  }
  function walk(node: JSONContent, level: number) {
    if (node.type !== 'paragraph' && node.type !== 'heading') {
      const next = level + Number(node.type === 'bulletList' || node.type === 'orderedList');
      for (const child of node.content ?? []) walk(child, next);
      return;
    }
    let line: JSONContent[] = [];
    for (const run of node.content ?? []) {
      if (run.type === 'hardBreak') { add(Math.max(1,level), line); line=[]; continue; }
      if (run.type !== 'text') continue;
      const marks = (run.marks ?? []).flatMap(mark => mark.type !== 'textStyle' ? [mark] :
        mark.attrs?.color ? [{type:'textStyle',attrs:{color:mark.attrs.color}}] : []);
      if (node.type === 'heading' && !marks.some(m=>m.type==='bold')) marks.push({type:'bold'});
      for (const [i,text] of (run.text ?? '').split('\n').entries()) {
        if (i) { add(Math.max(1,level),line); line=[]; }
        if (text) line.push({type:'text',text,...(marks.length ? {marks} : {})});
      }
    }
    add(Math.max(1,level),line);
  }
  walk(doc,0);
  if (!root.content!.length) add(1,[]);
  return {type:'doc',content:[root]};
}

/** Existing plain text, Markdown links and box-wide styles become editable inline marks. */
export function readIssueDocument(value: string, formatValue: string): JSONContent {
  const format = readFormat(formatValue);
  if (format.version === 2 && record(format.doc).type === 'doc') {
    const doc = cleanIssueDocument(format.doc);
    if (issuePlainText(doc).trim() === value.replace(/\r\n/g, '\n').trim()) return doc;
  }
  const color = colorValue(format.color), size = typeof format.size === 'number' ? sizeValue(`${format.size}px`) : undefined;
  const marks = cleanMarks([...(format.bold === true ? [{ type: 'bold' }] : []), { type: 'textStyle', attrs: { ...(color && color.toUpperCase() !== '#33415C' ? { color } : {}), ...(size && size !== '13px' ? { fontSize: size } : {}) } }]);
  const content = value.replace(/\r\n/g, '\n').split('\n').map(line => {
    const runs: JSONContent[] = [], add = (text: string, href?: string | null) => { if (text) runs.push({ type: 'text', text, marks: [...marks, ...(href ? [{ type: 'link', attrs: { href } }] : [])] }); };
    let cursor = 0;
    for (const match of line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g)) {
      add(line.slice(cursor, match.index)); add(match[1], issueLink(match[2], false)); cursor = match.index! + match[0].length;
    }
    add(line.slice(cursor));
    return { type: 'paragraph', ...(runs.length ? { content: runs } : {}) };
  });
  return cleanIssueDocument({ type: 'doc', content });
}

export function issueFormatValue(doc: JSONContent, blockRisk: IssueRisk | null = null): string {
  // The existing body cell stays plain text; its Format cell stores the versioned document.
  return JSON.stringify({ version: 2, doc: cleanIssueDocument(doc), ...(blockRisk && { blockRisk }) });
}
