const MS = 86_400_000;

export type Day = number;

export function parseDay(value: unknown): Day | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / MS : null;
}

export function makeDay(year: number, month: number, day: number): Day {
  return Date.UTC(year, month, day) / MS;
}

const at = (day: Day) => new Date(day * MS);

export const yearOf = (day: Day) => at(day).getUTCFullYear();
export const monthOf = (day: Day) => at(day).getUTCMonth();
export const dateOf = (day: Day) => at(day).getUTCDate();

export function isoDay(day: Day | null): string {
  return day == null ? "" : at(day).toISOString().slice(0, 10);
}

export function fmtDay(day: Day | null | undefined): string {
  if (day == null) return "";
  return isoDay(day).split("-").reverse().join(".");
}

export function addMonths(day: Day, n: number): Day {
  return makeDay(yearOf(day), monthOf(day) + n, dateOf(day));
}

export function todayDay(): Day {
  const now = new Date();
  return makeDay(now.getFullYear(), now.getMonth(), now.getDate());
}

export interface Range {
  from: Day | null;
  to: Day | null;
}

export function inRange(day: Day | null, r: Range): boolean {
  return day != null && (r.from == null || day >= r.from)
    && (r.to == null || day <= r.to);
}

export function rangeText(r: Range): string {
  if (r.from == null && r.to == null) return "за всё время";
  const from = r.from == null ? "…" : fmtDay(r.from);
  return `${from} – ${r.to == null ? "…" : fmtDay(r.to)}`;
}
