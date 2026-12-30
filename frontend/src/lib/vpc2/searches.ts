import {
  type Day, type Range, fmtDay, inRange, parseDay,
} from "./dates";
import { SI_KK, bestBy, rankOf, stageIndex } from "./model";
import type { Model, Offer } from "./types";
import { groupBy, keyText, num, sum, uniq } from "./util";
import { type Sheet, listSheet } from "./xlsx";

export type Bucket = "none" | "stop" | "vb" | "neg" | "kk" | "res";

export interface BucketInfo {
  id: Bucket;
  label: string;
  short: string;
  color: string;
  image: [string, string];
}

export const BUCKETS: BucketInfo[] = [
  {
    id: "none", label: "Нет вариантов", short: "Нет вариантов",
    color: "var(--color-cat-stop)", image: ["#fbe4e1", "#a8352c"],
  },
  {
    id: "stop", label: "Все варианты остановлены", short: "Всё остановлено",
    color: "var(--color-st-stop)", image: ["#ebebe7", "#3d4048"],
  },
  {
    id: "vb", label: "Выборка", short: "Выборка",
    color: "var(--color-cat-watch)", image: ["#fbf1d6", "#6b4e00"],
  },
  {
    id: "neg", label: "Переговоры: ПО, АЦ, СЦ, ПцКк", short: "Переговоры",
    color: "var(--color-st-work)", image: ["#e6eafb", "#2f479c"],
  },
  {
    id: "kk", label: "Контракт и регистрация", short: "Контракт / рег.",
    color: "var(--color-st-contract)", image: ["#ddf1f4", "#17616c"],
  },
  {
    id: "res", label: "Есть РУ или заявка", short: "Есть РУ / заявка",
    color: "var(--color-st-result)", image: ["#e3f3e7", "#1a7f37"],
  },
];
const ORDER = new Map(BUCKETS.map((b, i) => [b.id, i]));
export const bucketRank = (b: Bucket) => ORDER.get(b)!;
export const bucketOf = (b: Bucket) => BUCKETS[bucketRank(b)];
const SI_PO = stageIndex("ПО");
export const CANCELLED = "Отменено";

export interface SearchRow {
  index: number;
  id: string;
  country: string;
  gen: string;
  genU: string;
  form: string;
  group: string | null;
  key: string;
  dose: string;
  curator: string;
  priority: string;
  category: string;
  status: string;
  requested: Day | null;
  age: number | null;
  forecast: number;
  reason: string;
  comment: string;
  here: Offer[];
  hereMakers: Offer[];
  other: Offer[];
  otherMakers: Offer[];
  otherCountries: string[];
  bucket: Bucket;
}

export interface Searches {
  rows: SearchRow[];
  groupForms: Map<string, string[]>;
  sources: Map<string, Offer[]>;
}

const live = (x: Offer) => x.kind === "active" || x.kind === "result";
const strongest = (rows: Offer[]) =>
  [...bestBy(rows, (x) => x.maker).values()]
    .sort((a, b) => rankOf(b) - rankOf(a));

function outcome(rows: Offer[]): Bucket {
  if (!rows.length) return "none";
  const alive = rows.filter(live);
  if (!alive.length) return "stop";
  if (alive.some((x) => x.kind === "result")) return "res";
  const best = Math.max(...alive.map((x) => x.si));
  if (best >= SI_KK) return "kk";
  return best >= SI_PO ? "neg" : "vb";
}

export function buildSearches(model: Model): Searches {
  const kvpp = model.ref.kvpp;
  if (!kvpp) return { rows: [], groupForms: new Map(), sources: new Map() };
  const groups = new Map(
    Object.entries(kvpp.form_groups).map(([f, g]) => [keyText(f), String(g)]),
  );
  const groupForms = new Map(
    [...groupBy(groups.entries(), ([, g]) => g).entries()]
      .map(([g, pairs]) => [g, pairs.map(([f]) => f)]),
  );
  const formKey = (form: string) => {
    const key = keyText(form);
    const group = groups.get(key);
    return group === undefined ? key : `#${group}`;
  };
  const sources = groupBy(
    model.offers, (x) => `${keyText(x.gen)}|${formKey(x.form)}`,
  );
  const at = Object.fromEntries(kvpp.cols.map((c, i) => [c, i]));

  const rows = kvpp.rows.map((row, index): SearchRow => {
    const text = (col: string) => {
      const value = row[at[col]];
      return value == null ? "" : String(value).trim();
    };
    const gen = text("Дженерик");
    const form = text("Форма");
    const country = text("Страна") || "—";
    const key = `${keyText(gen)}|${formKey(form)}`;
    const all = sources.get(key) ?? [];
    const here = all.filter((x) => x.country === country);
    const other = all.filter((x) => x.country !== country);
    const alive = other.filter((x) => x.kind !== "stopped");
    const requested = parseDay(row[at["Дата запроса"]]);
    return {
      index, id: text("ID"), country, gen, genU: keyText(gen), form, key,
      group: groups.get(keyText(form)) ?? null,
      dose: text("Доза"),
      curator: text("Куратор портфеля") || "—",
      priority: text("Приоритет") || "—",
      category: text("Категория") || "—",
      status: text("Статус") || "—",
      requested, age: requested == null ? null : model.built - requested,
      forecast: Number(row[at["Прогноз 1 год"]]) || 0,
      reason: text("Причина остановки"),
      comment: text("Комментарии") || text("Дополнительный комментарий"),
      here, hereMakers: strongest(here),
      other, otherMakers: strongest(alive),
      otherCountries: uniq(alive.map((x) => x.country)).sort(),
      bucket: outcome(here),
    };
  });
  return { rows, groupForms, sources };
}

export const isOpen = (x: SearchRow) =>
  x.bucket === "none" || x.bucket === "stop";
export const isElsewhere = (x: SearchRow) =>
  isOpen(x) && x.otherMakers.length > 0;

export interface SearchQuery {
  gen: string;
  country: string[];
  curator: string[];
  priority: string[];
  category: string[];
  status: string[];
  outcome: string[];
}

export const NOT_CANCELLED = "!cancelled";

export function searchFits(
  x: SearchRow, q: SearchQuery, skip: { country?: boolean; outcome?: boolean },
): boolean {
  const gen = keyText(q.gen);
  const [priority, category, status, wanted] = [
    q.priority[0], q.category[0], q.status[0], q.outcome[0],
  ];
  return (skip.country || !q.country.length || q.country.includes(x.country))
    && (!q.curator.length || q.curator.includes(x.curator))
    && (!priority || x.priority === priority)
    && (!category || x.category === category)
    && (!status || (status === NOT_CANCELLED
      ? x.status !== CANCELLED : x.status === status))
    && (!gen || x.genU.includes(gen))
    && (skip.outcome || !wanted
      || (wanted === "nores" ? x.bucket !== "res"
        : wanted === "elsewhere" ? isElsewhere(x) : x.bucket === wanted));
}

export interface SearchSummary {
  open: number;
  cancelled: number;
  development: number;
  found: number;
  work: number;
  elsewhere: number;
  none: number;
}

export function searchSummary(
  rows: SearchRow[], country: string | undefined, range: Range,
): SearchSummary {
  const all = rows.filter((x) => (!country || x.country === country)
    && (x.requested == null || inRange(x.requested, range)));
  const kept = all.filter((x) => x.status !== CANCELLED);
  const developed = (x: SearchRow) => /разраб/i.test(x.status);
  const own = kept.filter((x) => !developed(x));
  const count = (...ids: Bucket[]) =>
    own.filter((x) => ids.includes(x.bucket)).length;
  const elsewhere = own.filter(isElsewhere).length;
  return {
    open: kept.length,
    cancelled: all.length - kept.length,
    development: kept.length - own.length,
    found: count("kk", "res"),
    work: count("vb", "neg"),
    elsewhere,
    none: count("none", "stop") - elsewhere,
  };
}

export interface Source {
  offer: Offer;
  countries: string[];
}

export interface Repeat {
  key: string;
  gen: string;
  group: string | null;
  forms: string[];
  items: SearchRow[];
  best: SearchRow[];
  curators: string[];
  forecast: number;
  age: number;
  open: number;
  done: number;
  sources: Source[];
  ready: boolean;
  advice: string;
  tone: "good" | "bad" | "neutral";
}

const isReady = (x: Offer) => x.kind === "result" || x.reached >= SI_KK;

function sourcesOf(rows: Offer[]): Source[] {
  return [...groupBy(rows.filter(live), (x) => x.maker).values()]
    .map((own) => ({
      offer: own.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a)),
      countries: uniq(own.map((x) => x.country)).sort(),
    }))
    .sort((a, b) => rankOf(b.offer) - rankOf(a.offer)
      || b.countries.length - a.countries.length);
}

function advise(
  best: SearchRow[], sources: Source[], done: number, forecast: number,
): Pick<Repeat, "advice" | "tone"> {
  const open = best.filter(isOpen).map((x) => x.country).sort().join(", ");
  const top = sources[0];
  if (done === best.length) {
    return {
      advice: "Закрыто: во всех странах есть РУ или заявка", tone: "neutral",
    };
  }
  if (!open) {
    return {
      advice: "Во всех странах идёт работа, контроль сроков",
      tone: "neutral",
    };
  }
  if (!top) {
    const volume = forecast
      ? `, суммарный прогноз ${num(forecast)} уп./год` : "";
    return {
      advice: `Нет источника, нужен один общий поиск на ${best.length} стр.`
        + volume,
      tone: "bad",
    };
  }
  const { maker, raw, country } = top.offer;
  if (isReady(top.offer)) {
    return {
      advice: `Есть готовый источник: ${maker} (${raw} в `
        + `${top.countries.join(", ")}). Можно предложить для ${open}`,
      tone: "good",
    };
  }
  return {
    advice: `Источник в работе: ${maker} (${raw}, ${country}), `
      + `подключить ${open} к тем же переговорам`,
    tone: "neutral",
  };
}

export function repeats(rows: SearchRow[], searches: Searches): Repeat[] {
  return [...groupBy(rows, (x) => x.key).entries()].map(([key, items]) => {
    const byCountry = new Map<string, SearchRow>();
    for (const x of items) {
      const cur = byCountry.get(x.country);
      if (!cur || bucketRank(x.bucket) > bucketRank(cur.bucket)) {
        byCountry.set(x.country, x);
      }
    }
    const best = [...byCountry.values()].sort((a, b) =>
      bucketRank(a.bucket) - bucketRank(b.bucket)
      || a.country.localeCompare(b.country));
    const sources = sourcesOf(searches.sources.get(key) ?? []);
    const done = best.filter((x) => x.bucket === "res").length;
    const forecast = sum(items.map((x) => x.forecast));
    return {
      key, items, best, sources, done, forecast,
      gen: items[0].gen, group: items[0].group,
      forms: uniq(items.map((x) => x.form)),
      curators: uniq(items.map((x) => x.curator)),
      age: Math.max(0, ...items.map((x) => x.age ?? 0)),
      open: best.filter(isOpen).length,
      ready: sources.length > 0 && isReady(sources[0].offer),
      ...advise(best, sources, done, forecast),
    };
  });
}

const makerText = (x: Offer, form: string) =>
  `${x.maker}${keyText(x.form) === keyText(form) ? "" : ` [${x.form}]`} `
  + x.raw;

export const hereText = (x: SearchRow) =>
  x.hereMakers.map((y) => makerText(y, x.form)).join("; ");

export function searchesSheet(rows: SearchRow[]): Sheet {
  return listSheet(
    "Поиски",
    [
      "ID", "Страна", "МНН", "Форма", "Доза", "Приоритет", "Категория",
      "Куратор", "Дата запроса", "Дней в поиске", "Статус КВПП",
      "Итог по ВПЦ", "Заводы в стране (статус)",
      "Действующие варианты в других странах", "Страны", "Прогноз 1 год",
      "Причина остановки", "Комментарий", "Действие / ответ",
    ],
    rows.map((x) => [
      Number(x.id) || x.id, x.country, x.gen, x.form, x.dose, x.priority,
      x.category, x.curator, fmtDay(x.requested), x.age, x.status,
      bucketOf(x.bucket).short, hereText(x),
      x.otherMakers.map((y) => `${y.maker} (${y.country} ${y.raw})`)
        .join("; "),
      x.otherCountries.join(", "), x.forecast || "", x.reason, x.comment, "",
    ]),
    [7, 7, 30, 11, 14, 12, 18, 20, 11, 8, 12, 16, 40, 46, 16, 10, 24, 40, 30],
    [12, 13, 17],
  );
}

export function repeatsSheet(rows: Repeat[]): Sheet {
  return listSheet(
    "Повторы",
    [
      "МНН", "Формы", "Группа формы", "Стран", "Страны (итог по ВПЦ)",
      "ID поисков", "Без вариантов", "Σ прогноз 1 год",
      "Дольше всех ищем, дн.", "Кураторы", "Лучший источник в ВПЦ",
      "Все действующие источники", "Что делать",
    ],
    rows.map((g) => {
      const top = g.sources[0];
      return [
        g.gen, g.forms.join(", "), g.group, g.best.length,
        g.best.map((x) => `${x.country}: ${bucketOf(x.bucket).short}`)
          .join("; "),
        g.items.map((x) => x.id).join(", "), g.open, g.forecast || "",
        g.age || "", g.curators.join(", "),
        top ? `${top.offer.maker} (${top.offer.raw}, `
          + `${top.countries.join(", ")})` : "",
        g.sources.map((s) => `${s.offer.maker} ${s.offer.raw}`).join("; "),
        g.advice,
      ];
    }),
    [30, 18, 8, 7, 40, 20, 9, 12, 10, 26, 34, 46, 50],
    [4, 11, 12],
  );
}

