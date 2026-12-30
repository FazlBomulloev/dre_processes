import { better, stageName } from "./model";
import type { Offer } from "./types";
import { countBy, groupBy, ranked, uniq } from "./util";

export interface MakerRow {
  maker: string;
  mc: string;
  cat: string;
  rank: number;
  best: number;
  rows: Offer[];
  byCountry: Map<string, Offer>;
  forms: string[];
  gens: string[];
  results: number;
  active: number;
  stopped: number;
  stopComment: string;
}

const CATEGORY_RANK: Record<string, number> = { НПП: 0, "НПП-": 1, УДС: 2 };

export function makerRows(list: Offer[]): MakerRow[] {
  return [...groupBy(list, (x) => x.maker).entries()].map(([maker, rows]) => {
    const byCountry = new Map<string, Offer>();
    for (const x of rows) {
      if (better(x, byCountry.get(x.country))) byCountry.set(x.country, x);
    }
    const cat = ranked(countBy(rows, (x) => x.cat))[0][0];
    const lastStop = rows
      .filter((x) => x.kind === "stopped" && x.cmt)
      .sort((a, b) => (b.sd ?? 0) - (a.sd ?? 0))[0];
    const kinds = countBy(rows, (x) => x.kind);
    return {
      maker, mc: rows[0].mcountry, cat,
      rank: CATEGORY_RANK[cat] ?? 3,
      best: Math.max(...rows.map((x) => x.reached)),
      rows, byCountry,
      forms: uniq(rows.map((x) => [x.form, x.dose].filter(Boolean).join(" "))),
      gens: uniq(rows.map((x) => x.gen)),
      results: kinds.get("result") ?? 0,
      active: kinds.get("active") ?? 0,
      stopped: kinds.get("stopped") ?? 0,
      stopComment: lastStop?.cmt ?? "",
    };
  });
}

export const bestStage = (si: number) => si < 0 ? "—" : stageName(si);
