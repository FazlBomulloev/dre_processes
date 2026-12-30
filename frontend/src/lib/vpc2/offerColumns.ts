import { type ReactNode, createElement } from "react";
import { CountryCode } from "../../components/vpc/chips";
import {
  CategoryTag, CommentMark, OverDays, StatusTag,
} from "../../components/vpc2/tags";
import type { Column } from "../../hooks/useTable";
import { fmtDay } from "./dates";
import { KIND_RANK, holderText } from "./model";
import type { Offer } from "./types";

type OfferColumn = Column<Offer>;

const el = (
  component: (props: { offer: Offer }) => ReactNode,
) => (offer: Offer) => createElement(component, { offer });

const text = (
  id: string, label: string, value: (x: Offer) => string, wrap?: number,
): OfferColumn => ({ id, label, value, wrap });

export const OC = {
  no: {
    id: "no", label: "№", num: true,
    value: (x) => x.no, sort: (x) => Number(x.no) || x.no,
  },
  tm: text("tm", "ТМ", (x) => x.tm),
  gen: text("gen", "МНН", (x) => x.gen, 170),
  form: text("form", "Форма", (x) => x.form),
  dose: text("dose", "Доза", (x) => x.dose),
  country: {
    ...text("country", "Страна", (x) => x.country),
    cell: (x) => createElement(CountryCode, { code: x.country }),
  },
  maker: text("maker", "Завод", (x) => x.maker, 120),
  makerCountry: text("mc", "Страна завода", (x) => x.mcountry),
  category: {
    id: "cat", label: "Кат.", value: (x) => x.cat,
    cell: (x) => createElement(CategoryTag, { value: x.cat }),
    tip: "Категория завода: НПП партнёр, НПП- бывший партнёр, УДС переговоры",
  },
  status: {
    id: "status", label: "Статус", value: (x) => x.raw,
    sort: (x) => KIND_RANK[x.kind] * 100 + x.si, cell: el(StatusTag),
  },
  statusDate: {
    id: "sd", label: "Дата статуса", value: (x) => fmtDay(x.sd),
    sort: (x) => x.sd,
  },
  days: {
    id: "days", label: "Дней", num: true, value: (x) => x.days,
    tip: "Дней с даты статуса",
  },
  norm: { id: "norm", label: "Норма", num: true, value: (x) => x.norm },
  over: {
    id: "over", label: "Сверх нормы", num: true, value: (x) => x.over,
    cell: el(OverDays),
  },
  holder: text("holder", "Мяч у", holderText),
  bdm: text("bdm", "БДМ", (x) => x.bdm),
  analyst: text("an", "Аналитик", (x) => x.an),
  dru: text("dru", "ДРУ", (x) => x.dru),
  comment: {
    id: "cmt", label: "Комментарий", value: (x) => x.cmt,
    sort: (x) => x.cmtd, cell: el(CommentMark),
    tip: "Наведите на дату, чтобы прочитать комментарий",
  },
  reason: text("reason", "Причина стопа", (x) => x.reason, 150),
} satisfies Record<string, OfferColumn>;

export const LIST_COLUMNS: OfferColumn[] = [
  OC.no, OC.tm, OC.gen, OC.form, OC.dose, OC.country, OC.maker, OC.dru,
  OC.status, OC.statusDate, OC.days, OC.over, OC.holder, OC.comment,
];
