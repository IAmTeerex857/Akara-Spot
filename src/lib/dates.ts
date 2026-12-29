import type { Period } from "./types.ts";

/** One business time zone, so every user sees the same day. This one is Northern Cyprus, as in the database. */
export const BUSINESS_TZ = "Asia/Famagusta";

export function today(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function inPeriod(date: string, period: Period, now: string = today()): boolean {
  if (period === "all") return true;
  if (period === "today") return date === now;
  if (period === "week") return date <= now && date >= addDays(now, -6);
  return date.slice(0, 7) === now.slice(0, 7);
}
const f = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts });
const dayMonth = f({ day: "numeric", month: "short" });
const dayMonthYear = f({ day: "numeric", month: "short", year: "numeric" });
const long = f({ weekday: "long", day: "numeric", month: "long" });
const weekday = f({ weekday: "short" });
const utc = (d: string) => new Date(`${d}T00:00:00Z`);

export function formatDate(date: string, now: string = today()): string {
  if (date === now) return "Today";
  if (date === addDays(now, -1)) return "Yesterday";
  return (date.slice(0, 4) === now.slice(0, 4) ? dayMonth : dayMonthYear).format(utc(date));
}
export const formatShort = (d: string) => dayMonth.format(utc(d));
export const formatLong = (d: string) => long.format(utc(d));
export const formatWeekday = (d: string) => weekday.format(utc(d));
