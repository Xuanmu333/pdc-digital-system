export type TimeScale = "month" | "week" | "day";
export type TimeTick = { time: number; end: number; group: string; label: string; title: string; weekend: boolean };
const DAY = 86_400_000;

export function isoWeek(time: number): number {
  const thursday = new Date(time);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  return Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
}

export function timeScaleWidth(scale: TimeScale, start: number, end: number, available: number): number {
  return Math.max(available, 850, scale === "day" ? (end - start) / DAY * 36 + 48 : scale === "week" ? (end - start) / DAY * 12 + 48 : 0);
}

export function timeTicks(start: number, end: number, scale: TimeScale): TimeTick[] {
  const ticks: TimeTick[] = [];
  let previousMonth = -1, previousYear = -1;
  for (let time = start; time < end;) {
    const date = new Date(time), month = date.getUTCMonth(), year = date.getUTCFullYear();
    const next = scale === "month" ? Date.UTC(year, month + 1, 1) : time + (scale === "day" ? 1 : ((8 - date.getUTCDay()) % 7 || 7)) * DAY;
    const monthName = date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    const group = scale === "month" ? (year !== previousYear ? String(year) : "") : month !== previousMonth || year !== previousYear ? `${monthName} ${year}` : "";
    const label = scale === "month" ? monthName : scale === "week" ? `W${isoWeek(time)}` : `${date.getUTCDate()} ${date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).slice(0, 1)}`;
    ticks.push({ time, end: Math.min(next, end), group, label, title: date.toISOString().slice(0, 10), weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6 });
    previousMonth = month; previousYear = year; time = next;
  }
  return ticks;
}
