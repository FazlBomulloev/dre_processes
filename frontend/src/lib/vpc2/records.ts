import {
  type Product, isNew, isRemoved, portfolioStatus,
} from "./portfolio";
import type { PortfolioRef, TableRef } from "./types";
import { counted } from "./util";

export interface Records {
  title: string;
  note: string;
  head: string[];
  rows: string[][];
  wide?: number[];
  tone?: (value: string) => string | undefined;
}

export const markTone = (v: string) => {
  if (isRemoved(v)) return "text-bad-ink";
  return isNew(v) ? "font-semibold text-pos" : undefined;
};

export function productRecords(
  title: string, list: Product[], ref: PortfolioRef,
): Records {
  const why = list.some((p) => p.why && p.marks.some(isRemoved));
  const columns: [string, (p: Product) => string][] = [
    ["ТМ", (p) => p.tm], ["Класс", (p) => p.cls], ["МНН", (p) => p.mnn],
    ["Форма", (p) => p.form], ["Доза", (p) => p.dose],
  ];
  if (why) columns.push(["Причина ухода", (p) => p.why]);
  if (ref.hasMk) columns.push([ref.mkLabel || "Завод", (p) => p.mk]);
  if (ref.hasPk) columns.push([ref.pkLabel || "ПК", (p) => p.pk]);
  if (ref.hasStatus !== false) {
    columns.push(["Статус", (p) => portfolioStatus(p.st)]);
  }
  ref.years.forEach((y, k) => columns.push([String(y), (p) => p.marks[k]]));
  return {
    title, note: `${counted(list.length, "продукт", "продукта", "продуктов")}, источник: ${ref.file}`,
    head: columns.map(([label]) => label),
    rows: list.map((p) => columns.map(([, of]) => of(p))),
    tone: markTone,
  };
}

export function tableRecords(
  title: string, table: TableRef, file: string,
): Records {
  return {
    title, head: table.head, rows: table.rows,
    note: `${counted(table.rows.length, "продукт", "продукта", "продуктов")}, лист «${table.sheet}» файла «${file}»`,
    wide: table.head.flatMap((h, i) => (/комм/i.test(h) ? [i] : [])),
  };
}
