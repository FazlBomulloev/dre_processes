import { type Day, fmtDay, makeDay, yearOf } from "./dates";
import { stageDate, stageName } from "./model";
import type { CphiMaker, Model, Offer } from "./types";
import { groupBy, uniq } from "./util";
import { type Sheet, listSheet } from "./xlsx";

export const EVENTS = [
  { col: "5Кк", label: "Контракт подписан", short: "Кк" },
  { col: "6НПР", label: "Отправлено на регистрацию", short: "НПР" },
  { col: "8Р", label: "Получено РУ", short: "РУ" },
  { col: "9Зя", label: "Заявка размещена", short: "Зя" },
];

export const OUTCOMES = [
  "Работаем", "В процессе", "Нет результата", "Нет данных",
];

const LEGAL = new Set([
  "LTD", "LIMITED", "PRIVATE", "PVT", "LLC", "INC", "CO", "CORP",
  "CORPORATION", "COMPANY", "SA", "SPA", "SRL", "SL", "GMBH", "AG", "PLC",
  "JSC", "PJSC", "OJSC", "CJSC", "OOO", "ООО", "АО", "ЗАО", "ОАО", "ПАО",
  "AS", "AB", "BV", "NV", "KFT", "DOO", "DD", "AD", "SP", "ZOO", "PTE",
  "PTY", "SAS", "SARL", "KG", "OY", "TOO", "ТОО", "UAB", "SIA", "THE",
]);
const MIN_PREFIX = 4;

export function makerKey(name: string): string {
  return name.toUpperCase().replaceAll("Ё", "Е").replaceAll("&", " AND ")
    .replace(/[^0-9A-ZА-Я]+/g, " ").trim().split(" ")
    .filter((w) => w && !LEGAL.has(w)).join(" ");
}

export interface Factory extends CphiMaker {
  index: number;
  vpc: string[];
  first: number | null;
}

export interface Cphi {
  factories: Factory[];
  byMaker: Map<string, Factory>;
  years: number[];
  meet: (year: number) => Day;
}

export function buildCphi(model: Model): Cphi | null {
  const ref = model.ref.cphi;
  if (!ref?.rows.length) return null;
  const known = groupBy(uniq(model.offers.map((x) => x.maker)), makerKey);
  const names = [...known.keys()].filter(Boolean);
  const find = (name: string): string[] => {
    const key = makerKey(name);
    const exact = key && known.get(key);
    if (exact) return exact;
    if (key.length < MIN_PREFIX) return [];
    return names
      .filter((n) => n.startsWith(`${key} `) || key.startsWith(`${n} `))
      .flatMap((n) => known.get(n)!);
  };
  const factories = ref.rows.map((row, index): Factory => ({
    ...row, index, vpc: find(row.mk),
    first: row.years.length ? Math.min(...row.years) : null,
  }));
  const dates = model.ref.cphi_dates;
  return {
    factories,
    byMaker: new Map(factories.flatMap((f) => f.vpc.map((v) => [v, f]))),
    years: uniq(factories.flatMap((f) => f.years)).sort((a, b) => a - b),
    meet: (year) => {
      const [y, m, d] = (dates[year] ?? `${year}-10-01`).split("-")
        .map(Number);
      return makeDay(y, m - 1, d);
    },
  };
}

export interface CphiQuery {
  year: string[];
  fresh: boolean;
  outcome: string[];
  period: "meet" | "2023" | "all";
}

export interface FactoryStat {
  factory: Factory;
  rows: Offer[];
  created: Offer[];
  moved: Offer[];
  events: Offer[][];
  active: Offer[];
  stopped: Offer[];
  results: Offer[];
  last: { day: Day; short: string } | null;
}

export function factoryStat(
  factory: Factory, rows: Offer[], from: Day | null, built: Day,
): FactoryStat {
  const since = (day: Day | null) =>
    day != null && (from == null || day >= from) && day <= built;
  let last: FactoryStat["last"] = null;
  for (const x of rows) {
    for (const e of EVENTS) {
      const day = stageDate(x, e.col);
      if (day != null && (!last || day > last.day)) {
        last = { day, short: e.short };
      }
    }
  }
  return {
    factory, rows, last,
    created: rows.filter((x) => since(x.created)),
    moved: rows.filter((x) => from == null || x.dates.some(since)),
    events: EVENTS.map((e) => rows.filter((x) => since(stageDate(x, e.col)))),
    active: rows.filter((x) => x.kind === "active"),
    stopped: rows.filter((x) => x.kind === "stopped"),
    results: rows.filter((x) => x.kind === "result"),
  };
}

export interface CphiTotals {
  factories: number;
  known: number;
  rows: Offer[];
  created: Offer[];
  moved: Offer[];
  events: Offer[][];
  contracted: number;
}

export function totals(stats: FactoryStat[]): CphiTotals {
  return {
    factories: stats.length,
    known: stats.filter((s) => s.factory.vpc.length).length,
    rows: stats.flatMap((s) => s.rows),
    created: stats.flatMap((s) => s.created),
    moved: stats.flatMap((s) => s.moved),
    events: EVENTS.map((_, i) => stats.flatMap((s) => s.events[i])),
    contracted: stats.filter((s) => s.events[0].length).length,
  };
}

export interface MeetingRow extends CphiTotals {
  year: number;
  cumulative: number;
}

export interface CphiView {
  stats: FactoryStat[];
  total: CphiTotals;
  meetings: MeetingRow[];
  fresh: MeetingRow[];
  freshTotal: CphiTotals;
  undated: number;
}

export function cphiView(
  cphi: Cphi, offers: Offer[], q: CphiQuery, built: Day,
): CphiView {
  const rows = groupBy(
    offers.filter((x) => cphi.byMaker.has(x.maker)),
    (x) => cphi.byMaker.get(x.maker)!,
  );
  const year = q.year.length ? Number(q.year[0]) : null;
  const wanted = cphi.factories.filter((f) =>
    !q.outcome.length || f.st === q.outcome[0]);
  const from = (f: Factory) => {
    if (q.period === "all") return null;
    if (q.period === "2023") return makeDay(2023, 0, 1);
    return cphi.meet(year ?? f.first ?? 2023);
  };
  const stat = (f: Factory, day: Day | null) =>
    factoryStat(f, rows.get(f) ?? [], day, built);
  const stats = wanted
    .filter((f) => year == null
      || (q.fresh ? f.first === year : f.years.includes(year)))
    .map((f) => stat(f, from(f)));

  const byYear = (pick: (f: Factory, y: number) => boolean) => {
    let cumulative = 0;
    return cphi.years.map((y): MeetingRow => {
      const own = wanted.filter((f) => pick(f, y));
      cumulative += own.length;
      return {
        ...totals(own.map((f) => stat(f, cphi.meet(y)))),
        year: y, cumulative,
      };
    });
  };
  const dated = wanted.filter((f) => f.first != null);
  return {
    stats,
    total: totals(stats),
    meetings: byYear((f, y) => f.years.includes(y)),
    fresh: byYear((f, y) => f.first === y),
    freshTotal: totals(dated.map((f) => stat(f, cphi.meet(f.first!)))),
    undated: wanted.length - dated.length,
  };
}

export function eventYears(cphi: Cphi, built: Day): number[] {
  return uniq([...cphi.years, yearOf(built)])
    .filter((y) => y >= cphi.years[0]).sort((a, b) => a - b);
}

export function inYear(
  rows: Offer[], of: (x: Offer) => Day | null, year: number, built: Day,
): Offer[] {
  return rows.filter((x) => {
    const day = of(x);
    return day != null && day <= built && yearOf(day) === year;
  });
}

export function periodText(cphi: Cphi, q: CphiQuery): string {
  if (q.period === "all") return "за всё время";
  if (q.period === "2023") return "с 2023 года";
  return q.year.length
    ? `после CPHI ${q.year[0]}, с ${fmtDay(cphi.meet(Number(q.year[0])))}`
    : "после первой встречи на CPHI";
}

export function positionsSheet(rows: Offer[], cphi: Cphi): Sheet {
  return listSheet(
    "Позиции",
    [
      "Завод CPHI", "Годы CPHI", "№", "МНН", "Форма", "Доза", "Страна",
      "Производитель (ВПЦ)", "Статус", "Этап", "Дата статуса",
      ...EVENTS.map((e) => `${e.label} (${e.col})`),
      "БДМ", "Аналитик", "Комментарий", "Дата комм.",
    ],
    rows.map((x) => {
      const f = cphi.byMaker.get(x.maker);
      return [
        f?.mk, f?.years.join(", "), Number(x.no) || x.no, x.gen, x.form,
        x.dose, x.country, x.maker, x.raw, stageName(x.si), fmtDay(x.sd),
        ...EVENTS.map((e) => fmtDay(stageDate(x, e.col))),
        x.bdm, x.an, x.cmt, fmtDay(x.cmtd),
      ];
    }),
    [26, 14, 8, 30, 11, 14, 8, 26, 8, 26, 12, 12, 12, 12, 12, 20, 20, 60, 11],
    [17],
  );
}

export function factoriesSheet(
  stats: FactoryStat[], cphi: Cphi, period: string,
): Sheet {
  const { years } = cphi;
  return listSheet(
    "Заводы CPHI",
    [
      "Завод", "Как в ВПЦ", "Страна", "Впервые на CPHI", "Годы CPHI", "Итог",
      "Финальный вывод", ...years.map((y) => `Вывод ${y}`), "Категория",
      "БДМ", "Аналитик", "ИВП (файл)", "Позиций в ВПЦ", "В работе", "Стоп",
      "РУ/Зя сейчас", ...EVENTS.map((e) => `${e.label} (${period})`),
      `Новых позиций (${period})`, "Последний результат",
      "Продукты с контрактом",
    ],
    stats.map(({ factory: f, ...s }) => [
      f.mk, f.vpc.join("; ") || "не найден", f.c, f.first,
      f.years.join(", "), f.st, f.fin,
      ...years.map((y) => f.concl?.[y]), f.cat, f.bdm, f.an, f.ivp,
      s.rows.length, s.active.length, s.stopped.length, s.results.length,
      ...s.events.map((e) => e.length), s.created.length, fmtDay(s.last?.day),
      uniq(s.events[0].map((x) =>
        `${x.gen} ${x.form} ${x.dose} (${x.country})`)).join("; "),
    ]),
    [
      28, 28, 14, 9, 14, 14, 60, ...years.map(() => 50), 8, 20, 20, 8, 9, 9,
      9, 9, 12, 12, 12, 12, 12, 12, 80,
    ],
    [6, ...years.map((_, i) => 7 + i), 21 + years.length],
  );
}
