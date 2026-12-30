import { type ReactNode, useMemo, useState } from "react";
import type { CellValue } from "../lib/vpc2/xlsx";

export interface Column<T> {
  id: string;
  label: string;
  value: (row: T) => CellValue;
  sort?: (row: T) => CellValue;
  cell?: (row: T) => ReactNode;
  num?: boolean;
  wrap?: number;
  tip?: string;
  foot?: (rows: T[]) => ReactNode;
}

export interface Sort {
  id: string;
  dir: 1 | -1;
}

const text = new Intl.Collator("ru", { numeric: true });

function compare(a: CellValue, b: CellValue, dir: number): number {
  const noA = a == null || a === "";
  const noB = b == null || b === "";
  if (noA || noB) return Number(noA) - Number(noB);
  const diff = typeof a === "number" && typeof b === "number"
    ? a - b
    : text.compare(String(a), String(b));
  return diff * dir;
}

export function useTable<T>(
  rows: T[], columns: Column<T>[], initial: Sort, size = 100,
) {
  const [sort, setSort] = useState(initial);
  const [position, setPosition] = useState({ rows, page: 0 });

  const sorted = useMemo(() => {
    const column = columns.find((c) => c.id === sort.id) ?? columns[0];
    const key = column.sort ?? column.value;
    return rows
      .map((row) => ({ row, key: key(row) }))
      .sort((a, b) => compare(a.key, b.key, sort.dir))
      .map((x) => x.row);
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const page = position.rows === rows ? Math.min(position.page, pages - 1) : 0;

  return {
    columns,
    sort,
    sorted,
    page,
    pages,
    visible: sorted.slice(page * size, (page + 1) * size),
    setPage: (next: number) => setPosition({ rows, page: next }),
    toggle: (column: Column<T>) => {
      const fresh = column.num ? -1 : 1;
      setSort({
        id: column.id,
        dir: sort.id === column.id ? (-sort.dir as 1 | -1) : fresh,
      });
      setPosition({ rows, page: 0 });
    },
  };
}

export type Table<T> = ReturnType<typeof useTable<T>>;
