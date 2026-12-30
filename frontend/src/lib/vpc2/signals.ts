import { fmtDay } from "./dates";
import { ST, holderText, stageName } from "./model";
import type { Offer } from "./types";
import { groupBy, short, uniq } from "./util";
import { type Sheet, listSheet } from "./xlsx";

export const MAX_EXPORT = 100;
export const FRESH = 7;
export const OLD = 90;

export interface SignalFilter {
  si?: number;
  resp?: string;
  holder?: string;
  age?: "new" | "old";
}

export function matches(x: Offer, f: SignalFilter): boolean {
  return (f.si === undefined || x.si === f.si)
    && (!f.resp || x.resp === f.resp)
    && (!f.holder || x.holder === f.holder)
    && (!f.age || (f.age === "new" ? x.over! <= FRESH : x.over! > OLD));
}

export function grouped(rows: Offer[]): Offer[] {
  return [...rows].sort((a, b) =>
    holderText(a).localeCompare(holderText(b), "ru")
    || a.an.localeCompare(b.an, "ru") || b.over! - a.over!);
}

export function signalsSheet(rows: Offer[]): Sheet {
  return listSheet(
    "Застрявшие",
    [
      "Мяч у", "БДМ", "№", "ТМ", "МНН", "Форма", "Доза", "Страна",
      "Производитель", "Кат.", "Статус", "Этап", "Дата статуса",
      "Дней в статусе", "Норма", "Сверх нормы", "Последний комментарий",
      "Дата комм.", "Аналитик", "Ответ / действие",
    ],
    grouped(rows).map((x) => [
      holderText(x), x.bdm, Number(x.no) || x.no, x.tm, x.gen, x.form, x.dose,
      x.country, x.maker, x.cat, x.raw, stageName(x.si), fmtDay(x.sd), x.days,
      x.norm, x.over, x.cmt, fmtDay(x.cmtd), x.an, "",
    ]),
    [22, 20, 8, 18, 30, 11, 14, 8, 26, 7, 8, 26, 12, 9, 7, 9, 60, 11, 20, 40],
    [16],
  );
}

const messageHolder = (x: Offer) =>
  x.resp === "БДМ" ? `БДМ · ${x.bdm}` : x.resp;

export function signalsText(rows: Offer[], built: number): string {
  const sorted = grouped(rows);
  const countries = uniq(rows.map((x) => x.country)).sort().join(", ");
  const lines = [
    `Застрявшие позиции ВПЦ на ${fmtDay(built)} Проект:${countries}`,
  ];
  for (const [holder, own] of groupBy(sorted, messageHolder)) {
    lines.push(`${holder} — ${own.length} поз.`);
    for (const [analyst, list] of groupBy(own, (x) => x.an)) {
      const bdms = uniq(list.map((x) => x.bdm));
      const single = bdms.length === 1;
      lines.push(
        `Аналитик — ${analyst}${single ? ` · БДМ — ${bdms[0]}` : ""}:`,
      );
      for (const x of list) {
        lines.push(
          [
            `ID ${x.no}`, x.gen ? ` (${short(x.gen, 20)})` : "",
            x.maker === "—" ? "" : ` — ${x.maker}`,
            single ? "" : ` · БДМ ${x.bdm}`,
          ].join(""),
          `Посл статус: ${x.raw} — ${ST[x.si].name.toLowerCase()}, `
            + `с ${fmtDay(x.sd) || "—"}`,
          "Нов статус:",
        );
      }
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
