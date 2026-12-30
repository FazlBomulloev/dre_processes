import { stageChip, stageVar } from "../charts";
import { type Day, fmtDay, parseDay, yearOf } from "./dates";
import type { Kind, Model, Offer, Payload } from "./types";
import { groupBy, keyText } from "./util";

export interface Stage {
  key: string;
  name: string;
  norm: number | null;
  aliases: string[];
  result?: boolean;
}

export const ST: Stage[] = [
  { key: "Вб", name: "Выборка", norm: 30, aliases: ["ВП"] },
  { key: "ПО", name: "Прогноз объёма", norm: 30, aliases: [] },
  { key: "АЦ", name: "Анализ цен", norm: 30, aliases: [] },
  { key: "СЦ", name: "Согласование цены", norm: 30, aliases: [] },
  { key: "ПцКк", name: "Процесс контракта", norm: 60, aliases: [] },
  { key: "Кк", name: "Контракт", norm: 90, aliases: [] },
  {
    key: "ПцР", name: "Процесс регистрации", norm: 365,
    aliases: ["НПР", "КД"],
  },
  {
    key: "Р", name: "Получено РУ", norm: null, aliases: ["Р-"], result: true,
  },
  { key: "Зя", name: "Заявка", norm: null, aliases: ["За"], result: true },
];

const SI_BY_KEY = new Map(ST.map((s, i) => [s.key, i]));
export const stageIndex = (key: string) => SI_BY_KEY.get(key) ?? -1;

export const DATE_COLS = ([
  ["1ВП", "Вб"], ["2ПО", "ПО"], ["3АЦ", "АЦ"], ["4ПцКк", "ПцКк"],
  ["5Кк", "Кк"], ["6НПР", "ПцР"], ["7КД", "ПцР"], ["8Р", "Р"], ["9Зя", "Зя"],
] as const).map(([col, key]) => ({ col, si: stageIndex(key) }));

const COL_INDEX = new Map<string, number>(
  DATE_COLS.map((d, j) => [d.col, j]),
);
export const dateIndex = (col: string) => COL_INDEX.get(col) ?? -1;
export const stageDate = (x: Offer, col: string) => x.dates[dateIndex(col)];

export const IN_WORK = ST.map((_, i) => i).filter((i) => !ST[i].result);
export const FUNNEL_STAGES = [...new Set(DATE_COLS.map((d) => d.si))];
export const SI_KK = stageIndex("Кк");

export const stageName = (si: number) =>
  si < 0 ? "этап не указан" : `${ST[si].key} ${ST[si].name}`;

const LATIN: Record<string, string> = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р",
  T: "Т", X: "Х", Y: "У", a: "а", c: "с", e: "е", k: "к", o: "о", p: "р",
  x: "х", y: "у",
};
export const canon = (s: string) =>
  [...s].map((c) => LATIN[c] ?? c).join("").toUpperCase().replace(/\s+/g, "");

const BY_BODY = new Map<string, number>();
ST.forEach((s, i) => {
  [s.key, ...s.aliases].forEach((k) => BY_BODY.set(canon(k), i));
});

export function parseStatus(raw: string): { kind: Kind; si: number } {
  const text = raw.trim();
  if (!text) return { kind: "unknown", si: -1 };
  const whole = BY_BODY.get(canon(text));
  if (whole !== undefined) {
    return { kind: ST[whole].result ? "result" : "active", si: whole };
  }
  const si = BY_BODY.get(canon(text.slice(1))) ?? -1;
  if (/^[SsС]/.test(text)) return { kind: "stopped", si };
  if (/^[Nn]/.test(text)) return { kind: "inactive", si };
  return { kind: "unknown", si: -1 };
}

export function stateOf(kind: Kind, si: number): string {
  if (kind === "stopped") return "stop";
  if (kind === "result" || ST[si]?.key === "ПцР") return "result";
  if (kind === "inactive" || ST[si]?.key === "Кк") return "contract";
  return kind === "active" ? "work" : "unknown";
}

const chartCode = (si: number) =>
  ST[si].key === "Зя" ? "За" : ST[si].key;
export const stageColor = (si: number) => stageVar(chartCode(si));
export const stageTint = (si: number) => stageChip(chartCode(si));

export const KIND_RANK: Record<Kind, number> = {
  result: 4, inactive: 3, active: 2, stopped: 1, unknown: 0,
};
export const rankOf = (x: Offer) => KIND_RANK[x.kind] * 100 + x.reached;

export function better(x: Offer, current: Offer | undefined): boolean {
  return !current || rankOf(x) > rankOf(current);
}

export function bestBy<K>(list: Offer[], key: (x: Offer) => K) {
  const out = new Map<K, Offer>();
  for (const x of list) {
    const k = key(x);
    if (better(x, out.get(k))) out.set(k, x);
  }
  return out;
}

export function statusText(x: Offer): string {
  if (x.kind === "stopped") return `остановлено, ${stageName(x.si)}`;
  if (x.kind === "unknown") return "статус не распознан";
  if (x.kind === "inactive") return `${stageName(x.si)}, неактуально`;
  return stageName(x.si);
}

export const holderText = (x: Offer) =>
  x.resp === "БДМ" ? `БДМ ${x.bdm}` : x.resp;

export const commentTip = (x: Offer) =>
  x.cmt ? `${x.cmt}${x.cmtd != null ? `\n— ${fmtDay(x.cmtd)}` : ""}` : "";

export const HISTORIC = "Исторические";
export const ALTERNATIVE = "Альтернатива";

export function isLoss(x: Offer): boolean {
  return x.kind === "stopped" && x.lossGroup !== ALTERNATIVE
    && x.lossGroup !== HISTORIC;
}

function formGroups(rules: [string, string[]][]) {
  const cache = new Map<string, string>();
  const lists = rules.map(
    ([name, list]) => [name, list.map((p) => p.toUpperCase())] as const,
  );
  return (form: string) => {
    if (!form) return "Не указана";
    let group = cache.get(form);
    if (group === undefined) {
      const text = form.toUpperCase().trim();
      group = lists.find(([, l]) => l.some((p) => text.startsWith(p)))?.[0]
        ?? (lists.length ? "Прочие" : form);
      cache.set(form, group);
    }
    return group;
  };
}

function firstEntry(dates: (Day | null)[]) {
  let entry: { day: Day; si: number } | null = null;
  dates.forEach((day, j) => {
    if (day == null) return;
    const { si } = DATE_COLS[j];
    if (!entry || day < entry.day || (day === entry.day && si < entry.si)) {
      entry = { day, si };
    }
  });
  return entry;
}

export function buildModel(payload: Payload): Model {
  const built = parseDay(payload.data_date)!;
  const at = Object.fromEntries(payload.fields.map((f, i) => [f, i]));
  const groupOf = formGroups(payload.reference.form_groups);

  const offers = payload.rows.map((row): Offer => {
    const text = (field: string): string => {
      const value = row[at[field]];
      if (value == null) return "";
      const words = payload.dictionaries[field];
      return words ? words[value as number] : String(value);
    };
    const raw = text("status").trim();
    const { kind, si } = parseStatus(raw);
    const sd = parseDay(row[at.status_date]);
    const days = sd == null ? null : built - sd;
    const norm = kind === "active" && si >= 0 ? ST[si].norm : null;
    const over = norm != null && days != null ? days - norm : null;
    const dates = (row[at.stages] as (string | null)[]).map(parseDay);
    let reached = kind === "unknown" ? -1 : si;
    dates.forEach((d, j) => {
      if (d != null && DATE_COLS[j].si > reached) reached = DATE_COLS[j].si;
    });
    const resp = text("responsible");
    const bdm = text("bdm");
    const created = parseDay(row[at.created]);
    const gen = text("generic");
    const form = text("form");
    const dose = text("dose");
    const country = text("country") || "—";
    const tmRu = text("tm_ru");
    const tmEn = text("tm_en");
    const fc = row[at.forecast] as number[];
    const reason = row[at.reason] as [string, string] | null;
    const stopped = kind === "stopped" && reason;
    return {
      id: row[at.id] as number,
      no: text("no"),
      raw, kind, si, state: stateOf(kind, si), sd, days, norm, over,
      stuck: over != null && over > 0,
      reached, dates, entry: firstEntry(dates),
      resp: resp || "Не указан",
      holder: resp === "БДМ" ? bdm || "БДМ (не указан)" : resp || "Не указан",
      bdm: bdm || "Не указан",
      an: text("analyst") || "Не указан",
      country,
      maker: text("maker") || "—",
      mcountry: text("maker_country") || "—",
      cat: text("category") || "—",
      gen, genU: gen.toUpperCase(), combo: gen.includes("+"),
      form, fg: groupOf(form), dose, pack: text("pack"),
      tmRu, tmEn, tm: tmRu || tmEn, tmKey: keyText(tmEn || tmRu),
      klass: text("klass") || "—",
      dru: text("holder") || "—",
      created, year: created == null ? "—" : String(yearOf(created)),
      fc, fcSum: fc[0] + fc[1] + fc[2],
      poD: parseDay(row[at.forecast_sent]),
      moq: row[at.moq] as number | null,
      cmt: text("comment"), cmtd: parseDay(row[at.comment_date]),
      reason: stopped ? stopped[1] : "",
      lossGroup: stopped ? stopped[0] : "",
      pk: [keyText(gen), keyText(form), keyText(dose), country].join("|"),
    };
  });

  for (const same of groupBy(offers, (x) => x.pk).values()) {
    if (same.length < 2) continue;
    for (const x of same) {
      if (x.kind !== "stopped" || x.lossGroup === HISTORIC) continue;
      const replaced = same.some((y) =>
        y !== x && y.kind !== "stopped" && y.kind !== "unknown"
        && y.reached >= x.reached);
      if (replaced) x.lossGroup = ALTERNATIVE;
    }
  }

  return {
    offers,
    byId: new Map(offers.map((x) => [x.id, x])),
    built,
    fileName: payload.file_name,
    ref: payload.reference,
  };
}
