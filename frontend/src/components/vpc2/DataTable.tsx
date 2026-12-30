import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import type { Table } from "../../hooks/useTable";
import { formatInt } from "../../lib/format";

const INTERACTIVE = "button,a,input,label";

export function DataTable<T>({
  table, rowKey, onRow, selected, lead, leadHead, foot = false,
  maxHeight = 640, empty = "Ничего не найдено",
}: {
  table: Table<T>;
  rowKey: (row: T) => string | number;
  onRow?: (row: T) => void;
  selected?: (row: T) => boolean;
  lead?: (row: T) => ReactNode;
  leadHead?: ReactNode;
  foot?: boolean;
  maxHeight?: number;
  empty?: string;
}) {
  const { columns, sort } = table;
  const span = columns.length + (lead ? 1 : 0);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        className="min-w-0 overflow-auto rounded-inner border border-line"
        style={{ maxHeight }}
      >
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              {lead && (
                <th className="sticky top-0 z-[2] w-9 border-b border-line bg-subtle px-2.5">
                  {leadHead}
                </th>
              )}
              {columns.map((c) => {
                const active = sort.id === c.id;
                const Arrow = sort.dir > 0 ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={c.id}
                    aria-sort={active
                      ? sort.dir > 0 ? "ascending" : "descending"
                      : undefined}
                    className="sticky top-0 z-[2] border-b border-line bg-subtle p-0 font-medium text-muted"
                  >
                    <button
                      type="button"
                      data-tip={c.tip}
                      onClick={() => table.toggle(c)}
                      className={clsx(
                        "tr-soft flex w-full items-center gap-1 whitespace-nowrap border-0 bg-transparent px-3 py-2.5 text-xs hover:text-fg",
                        c.num ? "justify-end" : "justify-start",
                        active && "font-semibold text-fg",
                      )}
                    >
                      {c.label}
                      {active && <Arrow size={12} />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {table.visible.map((row) => (
              <tr
                key={rowKey(row)}
                tabIndex={onRow ? 0 : undefined}
                onClick={onRow && ((e) => {
                  if ((e.target as Element).closest(INTERACTIVE)) return;
                  onRow(row);
                })}
                onKeyDown={onRow && ((e) => {
                  if (e.key === "Enter" && e.target === e.currentTarget) {
                    onRow(row);
                  }
                })}
                className={clsx(
                  "group",
                  "tr-soft", onRow && "cursor-pointer hover:bg-sidebar",
                  selected?.(row) && "bg-accent-tint",
                )}
              >
                {lead && (
                  <td className="border-b border-line px-2.5 text-center align-middle">
                    {lead(row)}
                  </td>
                )}
                {columns.map((c) => {
                  const value = c.value(row);
                  return (
                    <td
                      key={c.id}
                      className={clsx(
                        "border-b border-line px-3 py-2.5 align-middle",
                        c.num && "text-right tabular-nums",
                        c.wrap ? "break-words" : "whitespace-nowrap",
                      )}
                      style={c.wrap ? { minWidth: c.wrap } : undefined}
                    >
                      {c.cell
                        ? c.cell(row)
                        : typeof value === "number"
                          ? formatInt(value)
                          : value || <span className="text-faint">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            {table.visible.length === 0 && (
              <tr>
                <td
                  colSpan={span}
                  className="px-3 py-10 text-center text-sm text-faint"
                >
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
          {foot && table.sorted.length > 0 && (
            <tfoot>
              <tr>
                {lead && <td className="sticky bottom-0 bg-subtle" />}
                {columns.map((c) => (
                  <td
                    key={c.id}
                    className={clsx(
                      "sticky bottom-0 border-t border-line bg-subtle px-3 py-2.5 font-semibold",
                      c.num && "text-right tabular-nums",
                    )}
                  >
                    {c.foot?.(table.sorted)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Pager
        page={table.page}
        pages={table.pages}
        total={table.sorted.length}
        onPage={table.setPage}
      />
    </div>
  );
}

export function Pager({
  page, pages, total, onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (pages < 2) return null;
  const button =
    "tr-soft flex size-8 items-center justify-center rounded-lg border-0 bg-subtle text-fg hover:bg-seg disabled:cursor-default disabled:opacity-40";
  return (
    <div className="flex items-center gap-2.5 text-[13px] text-muted">
      <button
        type="button"
        aria-label="Предыдущая страница"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
        className={button}
      >
        <ChevronLeft size={16} />
      </button>
      <span className="tabular-nums">{page + 1} из {pages}</span>
      <button
        type="button"
        aria-label="Следующая страница"
        disabled={page >= pages - 1}
        onClick={() => onPage(page + 1)}
        className={button}
      >
        <ChevronRight size={16} />
      </button>
      <span className="text-faint">{formatInt(total)} строк</span>
    </div>
  );
}
