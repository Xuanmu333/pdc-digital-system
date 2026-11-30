/** Preserve existing column positions; new fields are appended beyond all data. */
export function issueTableHeader(title: string, current: string[], expected: readonly string[], rows: unknown[][] = []): string[] {
  const header = current.map(value => value.trim());
  const fields = header.filter(Boolean);
  if (!fields.length) {
    if (rows.some(row => row.some(value => String(value ?? '').trim()))) throw new Error(`${title} 已有数据但表头为空，已停止写入以避免覆盖数据`);
    return [...expected];
  }
  if (header[0] !== 'Project') throw new Error(`${title} 缺少首列 Project 主键，已停止写入`);
  if (new Set(fields).size !== fields.length) throw new Error(`${title} 存在重名表头，已停止写入以避免错列`);
  const missing = expected.filter(field => !header.includes(field));
  if (!missing.length) return header;
  const width = rows.reduce((max, row) => Math.max(max, row.length), header.length);
  return [...Array.from({length: width}, (_, index) => header[index] ?? ''), ...missing];
}
