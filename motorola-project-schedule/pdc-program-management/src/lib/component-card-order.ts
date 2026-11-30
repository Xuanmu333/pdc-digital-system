import type { ComponentAggregationConfig } from "./component-standard";

export function normalizeCardOrder(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, keys]) => Array.isArray(keys)).map(([scope, keys]) => [
    scope, [...new Set((keys as unknown[]).filter((key): key is string => typeof key === "string"))],
  ]));
}

export function cardOrderScope(config: Pick<ComponentAggregationConfig, "categoryBy" | "groupBy">, category: string): string {
  return JSON.stringify([config.categoryBy, config.groupBy, category]);
}

export function orderedCards<T extends { key: string }>(cards: T[], saved: string[] = []): T[] {
  const ranks = new Map(saved.map((key, index) => [key, index]));
  return [...cards].sort((a, b) => (ranks.get(a.key) ?? saved.length) - (ranks.get(b.key) ?? saved.length));
}

export function moveCard(keys: string[], source: string, target: string): string[] {
  const from = keys.indexOf(source), to = keys.indexOf(target);
  if (from < 0 || to < 0 || from === to) return keys;
  const next = [...keys];
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}
