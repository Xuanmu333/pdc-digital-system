export function orderHeatmapFields(fields: string[], savedOrder: string[]): string[] {
  const available = new Set(fields);
  const ordered = [...new Set(savedOrder)].filter(field => available.has(field));
  const seen = new Set(ordered);
  return [...ordered, ...fields.filter(field => !seen.has(field))];
}

export function moveHeatmapField(fields: string[], source: string, target: string): string[] {
  const from = fields.indexOf(source);
  const to = fields.indexOf(target);
  if (from < 0 || to < 0 || from === to) return fields;
  const next = [...fields];
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}
