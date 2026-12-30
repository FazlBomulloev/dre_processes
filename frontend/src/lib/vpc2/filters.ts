import type { Offer } from "./types";
import { countBy, ranked } from "./util";

export interface FilterDef {
  id: string;
  label: string;
  of: (x: Offer) => string;
  multi?: boolean;
  byName?: boolean;
}

export const FILTERS: FilterDef[] = [
  { id: "country", label: "Страна поиска", of: (x) => x.country },
  { id: "gen", label: "МНН", of: (x) => x.gen, multi: true },
  { id: "maker", label: "Завод", of: (x) => x.maker, multi: true },
  { id: "bdm", label: "БДМ", of: (x) => x.bdm, multi: true },
  { id: "an", label: "Аналитик", of: (x) => x.an },
  { id: "resp", label: "Ответственный", of: (x) => x.resp },
  { id: "mc", label: "Страна завода", of: (x) => x.mcountry },
  { id: "tm", label: "ТМ", of: (x) => x.tm, multi: true },
  { id: "dru", label: "ДРУ", of: (x) => x.dru },
  { id: "year", label: "Год создания", of: (x) => x.year, byName: true },
];

export type FilterValues = Record<string, string[]>;

export interface Option {
  value: string;
  label?: string;
  count?: number;
}

export function optionsOf(
  list: Offer[], of: (x: Offer) => string, byName = false,
): Option[] {
  const items = ranked(countBy(list, of)).filter(([v]) => v && v !== "—");
  if (byName) items.sort((a, b) => b[0].localeCompare(a[0]));
  return items.map(([value, count]) => ({ value, count }));
}

export function applyFilters(
  list: Offer[], values: FilterValues, skip?: string,
): Offer[] {
  const active = FILTERS
    .filter((f) => f.id !== skip && values[f.id]?.length)
    .map((f) => ({ of: f.of, wanted: new Set(values[f.id]) }));
  if (!active.length) return list;
  return list.filter((x) => active.every((f) => f.wanted.has(f.of(x))));
}
