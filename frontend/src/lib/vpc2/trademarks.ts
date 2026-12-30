import { KIND_RANK, bestBy } from "./model";
import type { Offer } from "./types";
import { countBy, groupBy, keyText, ranked, uniq } from "./util";

export interface TmQuery {
  gen: string;
  tm: string;
  mix: string[];
  dru: string[];
  country: string[];
  group: string[];
  status: string[];
  target: string[];
}

export interface Trademark {
  key: string;
  name: string;
  ru: string[];
  en: string[];
  gens: string[];
  otherGens: string[];
  forms: string[];
  drus: [string, number][];
  makers: string[];
  best: Map<string, Offer>;
  registered: number;
  rows: Offer[];
  busy: { offer: Offer; gens: string[] } | null;
}

export interface TmIndex {
  gens: Map<string, Set<string>>;
  use: Map<string, Offer[]>;
}

export function trademarkIndex(offers: Offer[]): TmIndex {
  const gens = new Map<string, Set<string>>();
  const use = new Map<string, Offer[]>();
  for (const x of offers) {
    if (!x.tmKey) continue;
    const known = gens.get(x.tmKey) ?? new Set<string>();
    gens.set(x.tmKey, known.add(x.gen));
    if (x.kind === "stopped") continue;
    for (const key of uniq([keyText(x.tmRu), keyText(x.tmEn)])) {
      if (!key) continue;
      const id = `${key}|${x.country}`;
      const own = use.get(id);
      if (own) own.push(x);
      else use.set(id, [x]);
    }
  }
  return { gens, use };
}

function busyIn(
  rows: Offer[], target: string | undefined, index: TmIndex,
): Trademark["busy"] {
  if (!target) return null;
  const keys = uniq(rows.flatMap((x) => [keyText(x.tmRu), keyText(x.tmEn)]));
  const used = keys.filter(Boolean)
    .flatMap((k) => index.use.get(`${k}|${target}`) ?? [])
    .sort((a, b) => KIND_RANK[b.kind] - KIND_RANK[a.kind]);
  return used.length
    ? { offer: used[0], gens: uniq(used.map((x) => x.gen)) } : null;
}

export function trademarks(offers: Offer[], q: TmQuery, index: TmIndex) {
  const gen = q.gen.trim().toUpperCase();
  const tm = q.tm.trim().toUpperCase();
  const [mix, dru, country, group, status, target] = [
    q.mix[0], q.dru[0], q.country[0], q.group[0], q.status[0], q.target[0],
  ];
  const fits = offers.filter((x) =>
    (status === "all" || x.kind === "result"
      || (status !== "ru" && x.kind === "active"))
    && (!mix || x.combo === (mix === "combo"))
    && (!gen || x.genU.includes(gen)) && (!dru || x.dru === dru)
    && (!country || x.country === country) && (!group || x.fg === group));
  const rows = fits.filter((x) => x.tmKey
    && (!tm || `${x.tmRu} ${x.tmEn}`.toUpperCase().includes(tm)));

  const list = [...groupBy(rows, (x) => x.tmKey).entries()].map(
    ([key, own]): Trademark => {
      const ru = uniq(own.map((x) => x.tmRu).filter(Boolean));
      const en = uniq(own.map((x) => x.tmEn).filter(Boolean));
      const gens = uniq(own.map((x) => x.gen));
      const best = bestBy(own, (x) => x.country);
      return {
        key, ru, en, gens, best, rows: own,
        name: ru[0] ?? en[0] ?? key,
        otherGens: [...index.gens.get(key) ?? []]
          .filter((g) => !gens.includes(g)),
        forms: uniq(own.map((x) => [x.form, x.dose].filter(Boolean).join(" "))),
        drus: ranked(countBy(own, (x) => x.dru)),
        makers: uniq(own.map((x) => x.maker)),
        registered: [...best.values()]
          .filter((x) => x.kind === "result").length,
        busy: busyIn(own, target, index),
      };
    },
  );
  return { list, rows, unnamed: fits.filter((x) => !x.tmKey).length };
}
