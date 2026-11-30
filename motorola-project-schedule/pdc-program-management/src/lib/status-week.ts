import { calendarDate, parseCalendarDate } from './apple-calendar';

const DAY = 86_400_000;

export function statusWeekStart(date: string): string | null {
  const time = parseCalendarDate(date);
  if (time === null) return null;
  const weekday = (new Date(time).getUTCDay() + 6) % 7;
  return calendarDate(time - weekday * DAY);
}

export function currentStatusWeek(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return statusWeekStart(`${value('year')}-${value('month')}-${value('day')}`)!;
}

export function statusWeekLabel(week: string): string {
  const time = parseCalendarDate(week);
  return time === null ? week : `${week} — ${calendarDate(time + 6 * DAY)}`;
}

export function statusWeekNumber(week: string): string {
  const monday = parseCalendarDate(week);
  if (monday === null) return '';
  const thursday = new Date(monday + 3 * DAY);
  const januaryFourth = Date.UTC(thursday.getUTCFullYear(), 0, 4);
  const firstMonday = januaryFourth - ((new Date(januaryFourth).getUTCDay() + 6) % 7) * DAY;
  return `W${String(Math.floor((monday - firstMonday) / (7 * DAY)) + 1).padStart(2, '0')}`;
}

export function latestStatusWeek(currentWeek: string, ...versions: Array<Record<string, unknown> | undefined>): string {
  return savedStatusWeeks(currentWeek, ...versions)[0] ?? '';
}

export function savedStatusWeeks(currentWeek: string, ...versions: Array<Record<string, unknown> | undefined>): string[] {
  return [...new Set(versions.flatMap(version => Object.keys(version ?? {})))].filter(week => isStatusWeek(week) && week <= currentWeek).sort().reverse();
}

export function statusVersionRecord(week: string, versions: Record<string, Record<string, string>> | undefined, draft?: Record<string, string>): Record<string, string> {
  return draft ?? versions?.[week] ?? {};
}

export function hasStatusRecord(record: Record<string, string>): boolean {
  return Object.entries(record).some(([field, value]) => field !== 'Project' && value.trim() !== '');
}

/** Only a successfully loaded, entirely new status gets the blank starter format. */
export function isNewStatusReport(...versions: Array<Record<string, unknown> | undefined>): boolean {
  return versions.length > 0 && versions.every(version => version !== undefined && Object.keys(version).length === 0);
}

export function isStatusWeek(value: string): boolean {
  return statusWeekStart(value) === value;
}
