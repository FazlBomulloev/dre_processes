import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport } from "../../hooks/useVpc2";
import type { Records } from "../../lib/vpc2/records";
import { keyText, num, short } from "../../lib/vpc2/util";
import { listSheet } from "../../lib/vpc2/xlsx";
import { DataTable } from "./DataTable";
import { ActionButton, ExcelButton, SearchBox } from "./controls";

const LIMIT = 28;

export function RecordsPanel({ title, note, head, rows, wide, tone }: Records) {
  const file = useExport();
  const [query, setQuery] = useState("");
  const long = useMemo(() => new Set(wide), [wide]);
  const all = useMemo(
    () => rows.map((cells, id) => ({ id, cells })), [rows],
  );
  const list = useMemo(() => {
    const needle = keyText(query);
    return all.filter((r) => !needle
      || r.cells.some((v) => keyText(v).includes(needle)));
  }, [all, query]);
  const columns = head.map((label, i): Column<(typeof all)[number]> => ({
    id: String(i), label, value: (r) => r.cells[i],
    wrap: long.has(i) ? 300 : undefined,
    cell: (r) => {
      const value = r.cells[i];
      if (!value) return <span className="text-faint">—</span>;
      if (long.has(i)) {
        return <span className="whitespace-pre-line">{value}</span>;
      }
      return (
        <span
          className={tone?.(value)}
          data-tip={value.length > LIMIT ? value : undefined}
        >
          {short(value, LIMIT)}
        </span>
      );
    },
  }));
  const table = useTable(list, columns, { id: "0", dir: 1 }, 200);
  const cells = table.sorted.map((r) => r.cells);

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm text-muted-2">{note}</span>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={query} onChange={setQuery} placeholder="Найти" />
        <span className="mr-auto text-[13px] text-muted-2">
          {num(list.length)} строк
        </span>
        {file.allowed && (
          <>
            <ActionButton
              icon={<Printer size={14} />}
              disabled={!list.length}
              tip="Откроется печать, выберите «Сохранить как PDF»"
              onClick={() => file.print(title, head, cells, long)}
            >
              PDF
            </ActionButton>
            <ExcelButton
              disabled={!list.length}
              onClick={() => file.excel(title, [listSheet(
                title, head, cells,
                head.map((_, i) => (long.has(i) ? 60 : 20)), wide,
              )], list.length)}
            />
          </>
        )}
      </div>
      <DataTable table={table} rowKey={(r) => r.id} maxHeight={5000} />
    </div>
  );
}
