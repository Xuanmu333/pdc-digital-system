import { parseCalendarDate } from "@/lib/apple-calendar";

const options = { timeZone: "UTC", year: "numeric", month: "long" } as const;
const month = new Intl.DateTimeFormat("en-US", options);
const day = new Intl.DateTimeFormat("en-US", { ...options, month: "short", day: "numeric" });

export function milestoneDate(iso: string, monthOnly = false) {
  const time = parseCalendarDate(iso);
  return time === null ? "Date unavailable" : (monthOnly ? month : day).format(time);
}
