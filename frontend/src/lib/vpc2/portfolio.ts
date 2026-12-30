import { type Day, type Range, yearOf } from "./dates";
import type { PortfolioRef } from "./types";
import { countBy, ranked } from "./util";

const IN_PORTFOLIO = new Set([
  "Есть в Пж", "Нв Пд", "Будет в Пж", "Ет Пж", "Пц П-Рег",
]);
export const isIn = (v: string) => IN_PORTFOLIO.has(v);
export const isNew = (v: string) => v === "Нв Пд";
export const isRemoved = (v: string) => v.startsWith("Удал");

const STATUS: Record<string, string> = {
  "1.Пж": "В портфеле",
  "2.Раз Зя": "Заявка размещена",
  "4.?": "Неясно (требования, уточнения)",
  "5.Пц Р": "В процессе регистрации",
  "8. Стоп Пц Р": "Регистрация остановлена",
  "8.Отк": "Отказ (наше решение)",
  "8.Отк (Пр*)": "Отказ производителя",
  "8.Отк Пр": "Отказ производителя",
  "8.Отк Зя": "Отказ по заявке",
  "8.Отк Р": "Отказ в регистрации",
  "": "Статус не указан",
};
export const portfolioStatus = (v: string) => STATUS[v] ?? v;

export interface Product {
  cls: string;
  st: string;
  tm: string;
  mnn: string;
  form: string;
  dose: string;
  pk: string;
  mk: string;
  why: string;
  marks: string[];
}

export interface PortfolioYear {
  year: number;
  start: Product[];
  end: Product[];
  added: Product[];
  removed: Product[];
  returned: Product[];
  kept: Product[];
  approved: Product[];
  unclear: Product[];
  forecast: boolean;
}

export interface PortfolioStats {
  years: PortfolioYear[];
  problems: { product: Product; why: string }[];
}

const wasSeen = (marks: string[]) => marks.some((m) => isIn(m) || isRemoved(m));

function yearStats(
  products: Product[], years: number[], k: number, built: Day,
): PortfolioYear {
  const now = (p: Product) => p.marks[k];
  const before = (p: Product) => (k ? p.marks[k - 1] : "");
  const start = products.filter((p) => k
    ? isIn(before(p))
    : (isIn(now(p)) && !isNew(now(p))) || isRemoved(now(p)));
  return {
    year: years[k],
    start,
    end: products.filter((p) => isIn(now(p))),
    added: products.filter((p) => isNew(now(p))),
    removed: products.filter((p) => isRemoved(now(p))),
    returned: k ? products.filter((p) =>
      isIn(now(p)) && !isNew(now(p)) && !isIn(before(p))
      && wasSeen(p.marks.slice(0, k))) : [],
    kept: start.filter((p) => isIn(now(p)) && !isNew(now(p))),
    approved: products.filter((p) => now(p) === "Получен РУ"),
    unclear: products.filter((p) => now(p) === "?"),
    forecast: years[k] > yearOf(built),
  };
}

function problem(p: Product, years: number[], k: number): string | null {
  const a = p.marks[k - 1];
  const b = p.marks[k];
  const [prev, year] = [years[k - 1], years[k]];
  if (isIn(b) && !isIn(a) && !isNew(b) && !wasSeen(p.marks.slice(0, k))) {
    return `${year}: «${b}», а в ${prev} не был в портфеле, нужно «Нв Пд»`;
  }
  if (isIn(a) && !isIn(b) && !isRemoved(b) && b !== "?") {
    return `${year}: пусто, а в ${prev} был в портфеле, нужно «Удал. Пд»`;
  }
  if (isIn(a) && isNew(b)) {
    return `${year}: «Нв Пд», хотя в ${prev} уже был в портфеле`;
  }
  return null;
}

export function portfolioStats(ref: PortfolioRef, built: Day): PortfolioStats {
  const offset = ref.yoff ?? 7;
  const products = ref.rows.map((row): Product => {
    const r = row.map((v) => String(v ?? ""));
    return {
      cls: r[0], st: r[1], tm: r[2], mnn: r[3], form: r[4], dose: r[5],
      pk: offset > 7 ? r[7] : "",
      mk: offset > 8 ? r[8] : "",
      why: offset > 9 ? r[9] : "",
      marks: ref.years.map((_, k) => r[offset + k] ?? ""),
    };
  });
  const problems: PortfolioStats["problems"] = [];
  for (const product of products) {
    for (let k = 1; k < ref.years.length; k += 1) {
      const why = problem(product, ref.years, k);
      if (why) problems.push({ product, why });
    }
  }
  return {
    years: ref.years.map((_, k) => yearStats(products, ref.years, k, built)),
    problems,
  };
}

export function balanced(y: PortfolioYear): boolean {
  return y.start.length + y.added.length + y.returned.length
    - y.removed.length === y.end.length;
}

export function addedInRange(stats: PortfolioStats, r: Range) {
  const years = stats.years.filter((y, k) => k > 0 && !y.forecast
    && (r.from == null || y.year > yearOf(r.from))
    && (r.to == null || y.year <= yearOf(r.to)));
  return { years, products: years.flatMap((y) => y.added) };
}

export const classText = (list: Product[], sep = " ") =>
  ranked(countBy(list, (p) => p.cls)).filter(([c]) => c)
    .map(([c, n]) => `${c}${sep}${n}`).join(", ");

export interface Refusal {
  cls: string;
  mnn: string;
  form: string;
  dose: string;
  mc: string;
  mk: string;
  cmt: string;
  cat: string;
}

export function refusals(ref: PortfolioRef): Refusal[] {
  return (ref.refusals?.rows ?? []).map((r) => ({
    cls: r[2] || "", mnn: r[3] || "", form: r[4] || "", dose: r[5] || "",
    mc: r[7] || "не указана", mk: r[8] || "", cmt: r[9] || "",
    cat: r[10] || "не указано",
  }));
}
