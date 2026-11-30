const DAY = 86400000;
export const calendarDate = (time: number) => new Date(time).toISOString().slice(0, 10);
export function parseCalendarDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && calendarDate(time) === value ? time : null;
}
export function calendarDays(month: number): (string | null)[] {
  const date = new Date(month), first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1), next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  const cells: (string | null)[] = Array.from({ length: (new Date(first).getUTCDay() + 6) % 7 }, () => null);
  for (let time = first; time < next; time += DAY) cells.push(calendarDate(time));
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function shiftCalendarMonth(value: string, delta: number): string {
  const time = parseCalendarDate(value); if (time === null) return value;
  const date = new Date(time), year = date.getUTCFullYear(), month = date.getUTCMonth() + delta;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return calendarDate(Date.UTC(year, month, Math.min(date.getUTCDate(), last)));
}
