import {
  type ReactNode, createContext, useCallback, useContext, useState,
} from "react";
import { logExport } from "../api/vpc2";
import { apiErrorText } from "../lib/apiError";
import { isoDay } from "../lib/vpc2/dates";
import type { FilterValues } from "../lib/vpc2/filters";
import { printTable } from "../lib/vpc2/print";
import type { Model, Offer } from "../lib/vpc2/types";
import {
  type CellValue, type Sheet, csv, saveBlob, workbook,
} from "../lib/vpc2/xlsx";
import { useSession } from "./useSession";

export interface ListOptions {
  target?: string;
  sort?: { id: string; dir: 1 | -1 };
}

export interface PanelSpec {
  title: string;
  eyebrow?: string;
  width?: number;
  body: ReactNode;
}

export interface Vpc2State {
  model: Model;
  market: string | null;
  base: string;
  offers: Offer[];
  filtered: Offer[];
  filters: FilterValues;
  setFilters: (values: FilterValues) => void;
  openCard: (offer: Offer) => void;
  openList: (title: string, offers: Offer[], options?: ListOptions) => void;
  openPanel: (panel: PanelSpec) => void;
  closePanel: () => void;
  notify: (text: string) => void;
}

export const Vpc2Context = createContext<Vpc2State | null>(null);

export function useVpc2(): Vpc2State {
  const value = useContext(Vpc2Context);
  if (!value) throw new Error("useVpc2 вне раздела ВПЦ2");
  return value;
}

const kept = new Map<string, unknown>();

export function forget() {
  kept.clear();
}

export function useKept<T>(name: string, initial: T) {
  const { base } = useVpc2();
  const key = `${base}:${name}`;
  const [value, setValue] = useState<T>(
    () => (kept.has(key) ? kept.get(key) as T : initial),
  );
  const change = useCallback((next: T) => {
    kept.set(key, next);
    setValue(next);
  }, [key]);
  return [value, change] as const;
}

export function useExport() {
  const { can } = useSession();
  const { model, market, notify } = useVpc2();
  const allowed = can("export:xlsx");

  const save = async (blob: () => Blob, file: string, count: number) => {
    try {
      await logExport(file, count);
      saveBlob(blob(), file);
      notify(`Скачано: ${file}`);
    } catch (e) {
      notify(apiErrorText(e, "Не удалось скачать файл"));
    }
  };
  const print = async (
    title: string, head: string[], rows: string[][],
    wide: ReadonlySet<number>,
  ) => {
    try {
      await logExport(`${title}.pdf`, rows.length);
    } catch (e) {
      notify(apiErrorText(e, "Не удалось подготовить PDF"));
      return;
    }
    printTable(title, model.built, head, rows, wide);
  };
  const fileName = (name: string, ext: string) => {
    const scope = market && !name.includes(market) ? `_${market}` : "";
    return `ВПЦ_${name}${scope}_${isoDay(model.built)}.${ext}`;
  };

  return {
    allowed,
    print,
    excel: (name: string, sheets: Sheet[], count: number) =>
      save(() => workbook(sheets), fileName(name, "xlsx"), count),
    csv: (name: string, rows: CellValue[][]) =>
      save(() => csv(rows), fileName(name, "csv"), rows.length - 1),
    image: (name: string, blob: Blob) =>
      save(() => blob, fileName(name, "png"), 0),
  };
}
