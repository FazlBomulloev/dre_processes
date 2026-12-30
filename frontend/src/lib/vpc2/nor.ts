import { fmtDay, parseDay } from "./dates";
import {
  SI_KK, parseStatus, rankOf,
} from "./model";
import type { Offer } from "./types";
import { countBy, groupBy, num, present, ranked, uniq } from "./util";
import {
  type Cell, type CellStyle, type Sheet, columnName, listSheet,
} from "./xlsx";

export const EMPTY = "(нет позиции)";

export interface Product {
  key: string;
  gen: string;
  form: string;
  dose: string;
  pack: string;
  maker: string;
  mc: string;
  cat: string;
  rows: Offer[];
  best: Map<string, Offer>;
}

export type NorField = "status" | "tm";

export interface ColumnFilter {
  statuses?: string[];
  text?: string;
  mode?: "filled" | "empty";
}

export interface NorQuery {
  gen: string;
  tm: string;
  makers: string[];
  group: string[];
  makerCountries: string[];
  category: string[];
  products: string[];
  inCountry: string[];
  countries: string[];
  view: "full" | "short";
  target: string[];
  plan: string[];
  columns: Record<string, ColumnFilter>;
  sort: { country: string; field: NorField; dir: 1 | -1 } | null;
}

export type Plan = Record<string, Record<string, string>>;

export const tmOf = (x: Offer | undefined) => x?.tmEn ?? "";
export const druOf = (x: Offer | undefined) =>
  (x && x.dru !== "—" ? x.dru : "");
export const columnKey = (country: string, field: NorField) =>
  `${country}|${field}`;
export const plannable = (x: Offer | undefined) =>
  !x || x.kind === "stopped" || x.kind === "inactive";

export function products(offers: Offer[]): Product[] {
  const groups = groupBy(offers, (x) =>
    [x.genU, x.form, x.dose, x.pack, x.maker].join("|"));
  return [...groups.entries()].map(([key, rows]) => {
    const best = new Map<string, Offer>();
    for (const x of rows) {
      const cur = best.get(x.country);
      const diff = cur ? rankOf(x) - rankOf(cur) : 1;
      if (diff > 0 || (diff === 0 && (x.sd ?? 0) > (cur!.sd ?? 0))) {
        best.set(x.country, x);
      }
    }
    const x = rows[0];
    return {
      key, rows, best, gen: x.gen, form: x.form, dose: x.dose, pack: x.pack,
      maker: x.maker, mc: x.mcountry, cat: x.cat,
    };
  });
}

function passesColumns(
  p: Product, columns: NorQuery["columns"], skip?: string,
): boolean {
  return Object.entries(columns).every(([key, f]) => {
    if (key === skip) return true;
    const [country, field] = key.split("|");
    const x = p.best.get(country);
    if (field === "status") {
      return !f.statuses || f.statuses.includes(x ? x.raw : EMPTY);
    }
    const tm = tmOf(x);
    if (f.mode === "filled" && !tm) return false;
    if (f.mode === "empty" && tm) return false;
    return !f.text || tm.toUpperCase().includes(f.text.toUpperCase());
  });
}

function candidate(p: Product, target: string, strong: boolean): boolean {
  return plannable(p.best.get(target)) && [...p.best.values()].some((x) =>
    x.country !== target && x.kind !== "stopped"
    && (!strong || x.reached >= SI_KK || x.kind === "result"));
}

const byName = (a: Product, b: Product) =>
  a.gen.localeCompare(b.gen) || a.form.localeCompare(b.form)
  || a.dose.localeCompare(b.dose, "ru", { numeric: true })
  || a.maker.localeCompare(b.maker);

export interface NorView {
  list: Product[];
  before: Product[];
  countries: string[];
  total: Map<string, number>;
  registered: Map<string, number>;
}

export function norView(
  offers: Offer[], q: NorQuery, plan: Plan, skip?: string,
): NorView {
  const gen = q.gen.trim().toUpperCase();
  const tm = q.tm.trim().toUpperCase();
  const makers = new Set(q.makers);
  const makerCountries = new Set(q.makerCountries);
  const cats = q.category[0]?.split(",");
  const target = q.target[0];
  const rows = offers.filter((x) =>
    (!cats || cats.includes(x.cat)) && (!q.group[0] || x.fg === q.group[0])
    && (!makerCountries.size || makerCountries.has(x.mcountry))
    && (!makers.size || makers.has(x.maker))
    && (!gen || x.genU.includes(gen)));

  const before = products(rows).filter((p) => {
    const kind = q.products[0];
    if (kind === "kk" && !p.rows.some((x) => x.reached >= SI_KK)) return false;
    if (kind === "ru" && !p.rows.some((x) => x.kind === "result")) return false;
    if (q.inCountry[0] && !p.best.has(q.inCountry[0])) return false;
    if (tm && !p.rows.some((x) =>
      `${x.tmEn} ${x.tmRu}`.toUpperCase().includes(tm))) return false;
    if (!target || !q.plan[0]) return true;
    if (q.plan[0] === "plan") return Boolean(plan[target]?.[p.key]);
    return candidate(p, target, q.plan[0] === "strong");
  });
  const list = before.filter((p) => passesColumns(p, q.columns, skip));

  const { sort } = q;
  if (sort) {
    const key = (p: Product) => {
      const x = p.best.get(sort.country);
      if (sort.field === "status") return x ? rankOf(x) : null;
      return tmOf(x) || null;
    };
    list.sort((a, b) => {
      const [va, vb] = [key(a), key(b)];
      if (va == null || vb == null) {
        return Number(va == null) - Number(vb == null) || byName(a, b);
      }
      const diff = typeof va === "number" && typeof vb === "number"
        ? va - vb : String(va).localeCompare(String(vb), "ru");
      return diff * sort.dir || byName(a, b);
    });
  } else {
    list.sort(byName);
  }

  const cells = list.flatMap((p) => [...p.best.values()]);
  const total = countBy(cells, (x) => x.country);
  const registered = countBy(
    cells.filter((x) => x.kind === "result"), (x) => x.country,
  );
  let countries = ranked(total).map(([c]) => c);
  if (q.countries.length) {
    const wanted = new Set(q.countries);
    countries = ranked(countBy(offers, (x) => x.country))
      .map(([c]) => c).filter((c) => wanted.has(c));
  }
  const pinned = [
    ...Object.keys(q.columns).map((k) => k.split("|")[0]), sort?.country,
  ].filter(present);
  countries = uniq([...(target ? [target] : []), ...countries, ...pinned]);
  return { list, before, countries, total, registered };
}

export function statusOptions(before: Product[], country: string) {
  return ranked(countBy(before, (p) => p.best.get(country)?.raw ?? EMPTY))
    .sort((a, b) => Number(a[0] === EMPTY) - Number(b[0] === EMPTY));
}

export const isResult = (raw: string) =>
  raw !== EMPTY && parseStatus(raw).kind === "result";

function elsewhere(p: Product, target: string): Offer[] {
  return [...p.best.values()]
    .filter((x) => x.country !== target)
    .sort((a, b) => rankOf(b) - rankOf(a));
}

const whereText = (p: Product, target: string) =>
  elsewhere(p, target).map((x) => `${x.country} ${x.raw}`).join("; ");

export function planned(
  offers: Offer[], plan: Plan, target: string,
): Product[] {
  const marks = plan[target] ?? {};
  return products(offers)
    .filter((p) => marks[p.key])
    .sort((a, b) =>
      a.maker.localeCompare(b.maker) || a.gen.localeCompare(b.gen));
}

export function planSheet(
  list: Product[], plan: Plan, target: string,
): Sheet {
  const names = (rows: Offer[], of: (x: Offer) => string) =>
    uniq(rows.map(of).filter(Boolean)).join("; ");
  return listSheet(
    `План ${target}`,
    [
      "Целевая страна", "Завод", "Страна завода", "Кат.", "МНН", "Форма",
      "Доза", "Упаковка", `Статус в ${target}`, "Где уже есть (страна статус)",
      "Лучший статус", "ТМ (ENG) в других странах", "БДМ", "Аналитик",
      "Добавлено в план", "Ответ / условия завода",
    ],
    list.map((p) => {
      const others = elsewhere(p, target);
      const best = others[0];
      return [
        target, p.maker, p.mc, p.cat, p.gen, p.form, p.dose, p.pack,
        p.best.get(target)?.raw ?? "нет", whereText(p, target),
        best ? `${best.raw} (${best.country})` : "",
        names(others, tmOf), names(others, (x) => x.bdm),
        names(others, (x) => x.an),
        fmtDay(parseDay(plan[target][p.key])), "",
      ];
    }),
    [9, 26, 14, 7, 32, 12, 14, 9, 10, 34, 14, 26, 20, 20, 12, 40],
    [9, 15],
  );
}

export function planText(list: Product[], target: string): string {
  const makers = groupBy(list, (p) => `${p.maker} (${p.mc})`);
  const lines = [
    `План для ${target} — ${list.length} поз. (${makers.size} заводов)`,
    "Просьба запросить у заводов условия по этим продуктам "
      + `для ${target}:`,
  ];
  let n = 0;
  for (const [maker, own] of makers) {
    lines.push("", `${maker} — ${own.length}:`);
    for (const p of own) {
      n += 1;
      lines.push([
        `${n}) ${p.gen}`, p.form, p.dose, p.pack && `уп. ${p.pack}`,
        `— уже есть: ${whereText(p, target) || "—"}`,
      ].filter(Boolean).join(" "));
    }
  }
  lines.push(
    "", "По каждому продукту: цена, МОК, досье, срок поставки — "
      + `и готовность завода работать на ${target}.`,
  );
  return lines.join("\n");
}

const FIXED: [string, number, CellStyle, (p: Product) => string][] = [
  ["МНН", 32, "bold", (p) => p.gen],
  ["Форма", 11, "cell", (p) => p.form],
  ["Доза", 16, "cell", (p) => p.dose],
  ["Уп.", 7, "center", (p) => p.pack],
  ["Завод", 26, "cell", (p) => p.maker],
];

export function norSheet(
  view: NorView, collapsed: (country: string) => boolean, built: number,
  filters: string[],
): Sheet {
  const { list, countries, total, registered } = view;
  const wide = new Map(countries.map((c) => [c, !collapsed(c)]));
  const s = (v: string, style: CellStyle): Cell => ({ v, s: style });
  const head: Cell[] = FIXED.map(([label]) => s(label, "head"));
  const sub: Cell[] = FIXED.map(() => s("", "head"));
  const widths = FIXED.map(([, w]) => w);
  const merges = FIXED.map((_, i) => `${columnName(i)}4:${columnName(i)}5`);
  for (const c of countries) {
    const at = head.length;
    const title = `${c}   ${num(registered.get(c) ?? 0)}/${num(total.get(c) ?? 0)}`;
    head.push(s(title, "group"));
    sub.push(s("статус", "group"));
    widths.push(9);
    if (wide.get(c)) {
      head.push(s("", "group"), s("", "group"));
      sub.push(s("ДРУ", "sub"), s("ТМ (ENG)", "sub"));
      widths.push(7, 20);
      merges.push(`${columnName(at)}4:${columnName(at + 2)}4`);
    }
  }
  const body = list.map((p) => [
    ...FIXED.map(([, , style, of]) => s(of(p), style)),
    ...countries.flatMap((c) => {
      const x = p.best.get(c);
      const status = s(x?.raw ?? "", (x?.state ?? "unknown") as CellStyle);
      return wide.get(c)
        ? [status, s(druOf(x), "center"), s(tmOf(x), "cell")] : [status];
    }),
  ]);
  return {
    name: "NOR",
    widths,
    merges,
    headRow: 5,
    freeze: { cols: FIXED.length, rows: 5 },
    heights: { 1: 22, 4: 22 },
    landscape: true,
    rows: [
      [s("NOR: продукты по странам", "title")],
      [s([
        `Данные на ${fmtDay(built)}`, `${num(list.length)} продуктов`,
        `${countries.length} стран`,
        ...(filters.length ? [`Фильтры: ${filters.join("; ")}`] : []),
      ].join(" · "), "note")],
      [s(
        "Цвет статуса: синий — в работе, бирюзовый — контракт, "
        + "зелёный — результат, без цвета — стоп. "
        + "В шапке страны: с РУ / всего продуктов.", "note",
      )],
      head, sub, ...body,
    ],
  };
}

export function norCsv(view: NorView): (string | number)[][] {
  return [
    [
      "МНН", "Форма", "Доза", "Упаковка", "Завод", "Страна завода",
      "Категория",
      ...view.countries.flatMap((c) =>
        [`${c} статус`, `${c} ДРУ`, `${c} ТМ ENG`]),
    ],
    ...view.list.map((p) => [
      p.gen, p.form, p.dose, p.pack, p.maker, p.mc, p.cat,
      ...view.countries.flatMap((c) => {
        const x = p.best.get(c);
        return [x?.raw ?? "", druOf(x), tmOf(x)];
      }),
    ]),
  ];
}

