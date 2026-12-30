import { formatInt } from "../format";
import { plural } from "../vpc";

export const num = (v: number | null | undefined) =>
  v == null ? "" : formatInt(v);

export const pct = (a: number, b: number) =>
  b ? `${Math.round((a / b) * 100)}%` : "—";

export const counted = (n: number, one: string, few: string, many: string) =>
  `${num(n)} ${plural(n, one, few, many)}`;

export function countBy<T, K>(list: Iterable<T>, key: (x: T) => K) {
  const out = new Map<K, number>();
  for (const x of list) {
    const k = key(x);
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

export function groupBy<T, K>(list: Iterable<T>, key: (x: T) => K) {
  const out = new Map<K, T[]>();
  for (const x of list) {
    const k = key(x);
    const items = out.get(k);
    if (items) items.push(x);
    else out.set(k, [x]);
  }
  return out;
}

export function ranked<K>(counts: Map<K, number>): [K, number][] {
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "ru"),
  );
}

const sortedNumbers = (values: number[]) => [...values].sort((a, b) => a - b);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  return sortedNumbers(values)[Math.floor(values.length / 2)];
}

export function quantile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const s = sortedNumbers(values);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}

export const keyText = (v: unknown) =>
  String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();

export const present = <T,>(v: T | null | undefined): v is T => v != null;

export const uniq = <T,>(list: Iterable<T>) => [...new Set(list)];

export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export function short(text: string, limit: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > limit ? `${t.slice(0, limit).trimEnd()}…` : t;
}

export function jumpTo(id: string) {
  document.getElementById(id)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const SHADES = [
  "oklch(0.88 0.05 268)", "oklch(0.76 0.09 268)", "oklch(0.62 0.13 268)",
  "oklch(0.48 0.15 268)", "oklch(0.38 0.14 268)",
];

export const heatShade = (value: number, top: number) =>
  SHADES[Math.min(
    SHADES.length, Math.max(1, Math.ceil((value / top) * SHADES.length)),
  ) - 1];
