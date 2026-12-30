import { fmtDay } from "./dates";
import { bestBy } from "./model";
import type { Offer } from "./types";
import { groupBy, sum, uniq } from "./util";
import { type Sheet, listSheet } from "./xlsx";

export interface ForecastProduct {
  key: string;
  offer: Offer;
  rows: Offer[];
  status: Map<string, Offer>;
  forecast: Map<string, Offer>;
  years: number[];
  total: number;
  last: number | null;
}

export interface ForecastCountry {
  country: string;
  products: number;
  years: number[];
  total: number;
  last: number | null;
  registered: number;
  stopped: number;
}

const yearsOf = (rows: Offer[]) =>
  [0, 1, 2].map((k) => sum(rows.map((x) => x.fc[k])));
const latest = (rows: Offer[]) => rows.reduce<number | null>(
  (best, x) => (x.poD != null && (best == null || x.poD > best)
    ? x.poD : best), null,
);

function newer(x: Offer, cur: Offer | undefined): boolean {
  if (!cur) return true;
  if (x.poD == null && cur.poD == null) return x.fcSum > cur.fcSum;
  return (x.poD ?? 0) > (cur.poD ?? 0);
}

export function forecastProducts(rows: Offer[]): ForecastProduct[] {
  const groups = groupBy(rows, (x) =>
    [x.genU, x.maker, x.form, x.dose, x.pack].join("|"));
  return [...groups.entries()].map(([key, own]) => {
    const forecast = new Map<string, Offer>();
    for (const x of own) {
      if (x.fcSum > 0 && newer(x, forecast.get(x.country))) {
        forecast.set(x.country, x);
      }
    }
    const sent = [...forecast.values()];
    const years = yearsOf(sent);
    return {
      key, rows: own, offer: own[0], forecast, years,
      status: bestBy(own, (x) => x.country),
      total: sum(years), last: latest(sent),
    };
  });
}

export function forecastCountries(
  list: ForecastProduct[],
): ForecastCountry[] {
  const pairs = list.flatMap((p) =>
    [...p.forecast.values()].map((x) => ({ p, x })));
  return [...groupBy(pairs, ({ x }) => x.country).entries()].map(
    ([country, own]) => {
      const rows = own.map(({ x }) => x);
      const years = yearsOf(rows);
      const kinds = own.map(({ p }) => p.status.get(country)!.kind);
      return {
        country, years, products: own.length, total: sum(years),
        last: latest(rows),
        registered: kinds.filter((k) => k === "result").length,
        stopped: kinds.filter((k) => k === "stopped").length,
      };
    },
  );
}

export function forecastSheet(
  list: ForecastProduct[], sentOnly: boolean,
): Sheet {
  return listSheet(
    "Прогнозы",
    [
      "МНН", "Производитель", "Страна завода", "Кат.", "Форма", "Доза",
      "Упаковка", "Страна", "Статус в стране", "Прогноз год 1",
      "Прогноз год 2", "Прогноз год 3", "Σ 3 года", "Дата ПО", "МОК",
      "№ позиции",
    ],
    list.flatMap((p) => {
      const countries = uniq([
        ...p.forecast.keys(), ...(sentOnly ? [] : p.status.keys()),
      ]).sort();
      return countries.map((c) => {
        const x = p.forecast.get(c);
        const own = p.status.get(c)!;
        const no = (x ?? own).no;
        return [
          p.offer.gen, p.offer.maker, p.offer.mcountry, p.offer.cat,
          p.offer.form, p.offer.dose, p.offer.pack, c, own.raw,
          ...[0, 1, 2].map((k) => x?.fc[k]), x?.fcSum, fmtDay(x?.poD),
          x?.moq, Number(no) || no,
        ];
      });
    }),
    [30, 26, 14, 7, 11, 14, 9, 8, 10, 12, 12, 12, 12, 11, 10, 10],
  );
}
