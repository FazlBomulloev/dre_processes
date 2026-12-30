import type { Day } from "./dates";

export type Kind = "active" | "result" | "stopped" | "inactive" | "unknown";

export interface Offer {
  id: number;
  no: string;
  raw: string;
  kind: Kind;
  si: number;
  state: string;
  sd: Day | null;
  days: number | null;
  norm: number | null;
  over: number | null;
  stuck: boolean;
  reached: number;
  dates: (Day | null)[];
  entry: { day: Day; si: number } | null;
  resp: string;
  holder: string;
  bdm: string;
  an: string;
  country: string;
  maker: string;
  mcountry: string;
  cat: string;
  gen: string;
  genU: string;
  combo: boolean;
  form: string;
  fg: string;
  dose: string;
  pack: string;
  tmRu: string;
  tmEn: string;
  tm: string;
  tmKey: string;
  klass: string;
  dru: string;
  year: string;
  created: Day | null;
  fc: number[];
  fcSum: number;
  poD: Day | null;
  moq: number | null;
  cmt: string;
  cmtd: Day | null;
  reason: string;
  lossGroup: string;
  pk: string;
}

export interface TableRef {
  head: string[];
  rows: string[][];
  sheet: string;
  cls?: number | null;
}

export interface PortfolioRef {
  file: string;
  years: number[];
  yoff?: number;
  rows: string[][];
  hasMk?: boolean;
  hasPk?: boolean;
  hasStatus?: boolean;
  mkLabel?: string;
  pkLabel?: string;
  mop?: TableRef | null;
  dev?: TableRef | null;
  refusals?: { sheet: string; rows: string[][] } | null;
}

export interface CphiMaker {
  mk: string;
  c: string;
  years: number[];
  bdm?: string;
  an?: string;
  cat?: string;
  st?: string;
  imp?: unknown;
  ivp?: number | string | null;
  fin?: string;
  rep?: string;
  erp?: boolean;
  concl?: Record<string, string>;
}

export interface CphiRef {
  file: string;
  sheet?: string;
  summary?: unknown;
  rows: CphiMaker[];
}

export interface KvppRef {
  source: string | null;
  form_groups: Record<string, number | string>;
  cols: string[];
  rows: unknown[][];
}

export interface ManualKpi {
  ru_from_portfolio?: boolean;
  reg_now?: number;
}

export interface Reference {
  form_groups: [string, string[]][];
  cphi_dates: Record<string, string>;
  manual_kpi: Record<string, ManualKpi>;
  portfolio: Record<string, PortfolioRef>;
  kvpp: KvppRef | null;
  cphi: CphiRef | null;
}

export interface Payload {
  loaded: true;
  data_date: string;
  file_name: string;
  fields: string[];
  dictionaries: Record<string, string[]>;
  rows: unknown[][];
  reference: Reference;
}

export interface Model {
  offers: Offer[];
  byId: Map<number, Offer>;
  built: Day;
  fileName: string;
  ref: Reference;
}
