import {
  type Day, type Range, addMonths, fmtDay, inRange, isoDay, makeDay,
  monthOf, rangeText, yearOf,
} from "./dates";
import {
  DATE_COLS, FUNNEL_STAGES, SI_KK, dateIndex, isLoss, stageDate, stageIndex,
} from "./model";
import type { Kind, Offer } from "./types";
import { groupBy, median, quantile } from "./util";

export interface FunnelQuery {
  months: number;
  from: Day | null;
  to: Day | null;
  start: number | null;
  mature: boolean;
  unit: "pos" | "prod";
}

export const DEFAULT_QUERY: FunnelQuery = {
  months: 36, from: null, to: null, start: null, mature: false, unit: "pos",
};

export const MAIN_COUNTRIES = ["GE", "KZ", "UZ", "KG"];

export function rangeOf(q: FunnelQuery, built: Day): Range {
  if (q.from != null || q.to != null) return { from: q.from, to: q.to };
  if (!q.months) return { from: null, to: null };
  return { from: addMonths(built, -q.months), to: built };
}

export function yearRange(year: number, built: Day): Range {
  return {
    from: makeDay(year, 0, 1), to: Math.min(makeDay(year, 11, 31), built),
  };
}

export function cohort(rows: Offer[], q: FunnelQuery, built: Day): Offer[] {
  const r = rangeOf(q, built);
  const limit = q.mature ? addMonths(built, -6) : null;
  return rows.filter((x) => {
    if (x.kind === "unknown" || !x.entry) return false;
    const { day, si } = x.entry;
    return (r.from == null || day >= r.from) && (r.to == null || day <= r.to)
      && (limit == null || day <= limit) && (q.start == null || si === q.start);
  });
}

export function scopeText(q: FunnelQuery, built: Day): string {
  const mature = q.mature
    ? `, только «зрелые» (вошли не позже ${fmtDay(addMonths(built, -6))})`
    : "";
  return `вошли в воронку ${rangeText(rangeOf(q, built))}${mature}`;
}

export interface Unit {
  entry: number;
  reached: number;
  kind: Kind;
  rows: Offer[];
}

function productKind(rows: Offer[]): Kind {
  const live = rows.filter((x) => x.kind !== "stopped");
  if (!live.length) return "stopped";
  if (live.some((x) => x.kind === "result")) return "result";
  return live.some((x) => x.kind === "inactive") ? "inactive" : "active";
}

export function units(rows: Offer[], unit: FunnelQuery["unit"]): Unit[] {
  if (unit === "pos") {
    return rows.map((x) => ({
      entry: x.entry!.si, reached: x.reached, kind: x.kind, rows: [x],
    }));
  }
  return [...groupBy(rows, (x) => x.pk).values()].map((same) => ({
    entry: Math.min(...same.map((x) => x.entry!.si)),
    reached: Math.max(...same.map((x) => x.reached)),
    kind: productKind(same),
    rows: same,
  }));
}

export interface StageStat {
  si: number;
  eligible: Unit[];
  reached: Unit[];
  stopped: Unit[];
  here: Unit[];
  passed: Unit[];
}

export function stageStats(list: Unit[]): StageStat[] {
  return FUNNEL_STAGES.map((si) => {
    const eligible = list.filter((u) => u.entry <= si);
    const reached = eligible.filter((u) => u.reached >= si);
    const at = reached.filter((u) => u.reached === si);
    return {
      si, eligible, reached,
      stopped: at.filter((u) => u.kind === "stopped"),
      here: at.filter((u) => u.kind !== "stopped"),
      passed: reached.filter((u) => u.reached > si),
    };
  }).filter((s) => s.eligible.length || s.reached.length);
}

export const rowsOf = (list: Unit[]) => list.flatMap((u) => u.rows);

export interface Metrics {
  rows: Offer[];
  units: Unit[];
  products: Unit[];
  stages: StageStat[];
  registered: Offer[];
  inRegistration: Offer[];
  signing: Offer[];
  stops: Offer[];
  losses: Offer[];
}

export function metrics(
  rows: Offer[], q: FunnelQuery, built: Day,
): Metrics {
  const r = rangeOf(q, built);
  const entered = cohort(rows, q, built);
  const list = units(entered, q.unit);
  const at = (key: string) => {
    const si = stageIndex(key);
    return rows.filter((x) => x.kind === "active" && x.si === si);
  };
  const stops = entered.filter((x) => x.kind === "stopped");
  return {
    rows: entered,
    units: list,
    products: q.unit === "prod" ? list : units(entered, "prod"),
    stages: stageStats(list),
    registered: rows.filter((x) => inRange(stageDate(x, "8Р"), r)),
    inRegistration: at("ПцР"),
    signing: at("ПцКк"),
    stops,
    losses: stops.filter(isLoss),
  };
}

export function conversion(m: Metrics, key: string) {
  const si = stageIndex(key);
  const eligible = m.units.filter((u) => u.entry <= si);
  return {
    done: eligible.filter((u) => u.reached >= si).length,
    total: eligible.length,
  };
}

export interface FunnelRow {
  si: number;
  eligible: number;
  reached: Offer[];
  byEntry: Map<number, Offer[] | null>;
  fromPrevious: { done: number; total: number } | null;
  here: Offer[];
  stopped: Offer[];
}

export function funnelTable(rows: Offer[], entries: number[]): FunnelRow[] {
  const out: FunnelRow[] = [];
  FUNNEL_STAGES.forEach((si, j) => {
    const eligible = rows.filter((x) => x.entry!.si <= si);
    if (!eligible.length && !rows.some((x) => x.reached >= si)) return;
    const reached = eligible.filter((x) => x.reached >= si);
    const at = reached.filter((x) => x.reached === si);
    const prev = j ? FUNNEL_STAGES[j - 1] : null;
    const before = prev == null
      ? []
      : rows.filter((x) => x.entry!.si <= prev && x.reached >= prev);
    out.push({
      si,
      eligible: eligible.length,
      reached,
      byEntry: new Map(entries.map((e) => [
        e,
        e > si
          ? null
          : reached.filter((x) => x.entry!.si === e),
      ])),
      fromPrevious: prev == null ? null : {
        done: before.filter((x) => x.reached >= si).length,
        total: before.length,
      },
      here: at.filter((x) => x.kind === "active"),
      stopped: at.filter((x) => x.kind === "stopped"),
    });
  });
  return out;
}

export const reachedContract = (rows: Offer[]) => ({
  done: rows.filter((x) => x.reached >= SI_KK),
  total: rows.filter((x) => x.entry!.si <= SI_KK).length,
});

export interface Duration {
  label: string;
  key: boolean;
  count: number;
  median: number | null;
  p75: number | null;
}

const KEY_PAIRS = [
  ["1ВП", "5Кк", "Выборка → контракт"],
  ["5Кк", "8Р", "Контракт → РУ"],
  ["8Р", "9Зя", "РУ → заявка"],
  ["1ВП", "8Р", "Весь путь: выборка → РУ"],
] as const;

export function durations(rows: Offer[]): Duration[] {
  const measure = (a: number, b: number, label: string, key: boolean) => {
    const values: number[] = [];
    for (const x of rows) {
      const from = x.dates[a];
      const to = x.dates[b];
      if (from != null && to != null && to >= from) values.push(to - from);
    }
    return {
      label, key, count: values.length,
      median: median(values), p75: quantile(values, 0.75),
    };
  };
  return [
    ...DATE_COLS.slice(1).map((d, j) =>
      measure(j, j + 1, `${DATE_COLS[j].col} → ${d.col}`, false)),
    ...KEY_PAIRS.map(([a, b, label]) =>
      measure(dateIndex(a), dateIndex(b), label, true)),
  ];
}

export const MONTH_SERIES = [
  { col: "1ВП", label: "Выборка", color: "var(--color-accent-bar)" },
  { col: "5Кк", label: "Контракт", color: "var(--color-st-contract)" },
  { col: "8Р", label: "Получено РУ", color: "var(--color-st-result)" },
  { col: "9Зя", label: "Заявка", color: "var(--color-cat-watch)" },
];

export interface MonthRow {
  month: string;
  values: number[];
}

export function monthly(rows: Offer[], built: Day, n: number): MonthRow[] {
  const months: MonthRow[] = [];
  const index = new Map<string, MonthRow>();
  for (let k = n; k >= 1; k -= 1) {
    const day = makeDay(yearOf(built), monthOf(built) - k, 1);
    const item = {
      month: isoDay(day).slice(0, 7), values: MONTH_SERIES.map(() => 0),
    };
    months.push(item);
    index.set(item.month, item);
  }
  MONTH_SERIES.forEach((s, i) => {
    for (const x of rows) {
      const day = stageDate(x, s.col);
      if (day == null) continue;
      const item = index.get(isoDay(day).slice(0, 7));
      if (item) item.values[i] += 1;
    }
  });
  return months;
}
