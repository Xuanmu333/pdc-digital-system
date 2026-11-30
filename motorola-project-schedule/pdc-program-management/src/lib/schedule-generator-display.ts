import type { Milestone } from './schedule-generator-model';

/** Display grouping only. IDs, dates and dependencies remain separate in the saved plan. */
export function sameDateMilestones(points: Milestone[]): Milestone[][] {
  const groups = new Map<string, Milestone[]>();
  for (const point of points) {
    const date = point.date || point.cwvDate;
    if (!date || point.visible === false) continue;
    const key = `${point.date ? 'por' : 'cwv'}:${date}`;
    const group = groups.get(key) ?? [];
    group.push(point); groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => (a[0].date || a[0].cwvDate!).localeCompare(b[0].date || b[0].cwvDate!));
}
