import { useMemo, useState } from "react";
import { type Column, type Sort, useTable } from "../../hooks/useTable";
import { useExport, useVpc2 } from "../../hooks/useVpc2";
import type { Offer } from "../../lib/vpc2/types";
import { keyText, num } from "../../lib/vpc2/util";
import type { Sheet } from "../../lib/vpc2/xlsx";
import { DataTable } from "./DataTable";
import { ActionButton, ExcelButton, SearchBox } from "./controls";

export interface PickListProps {
  offers: Offer[];
  columns: Column<Offer>[];
  sort: Sort;
  name: string;
  sheet: (rows: Offer[]) => Sheet;
}

export function PickList({
  offers, columns, sort, name, sheet,
}: PickListProps) {
  const { openCard } = useVpc2();
  const file = useExport();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const list = useMemo(() => {
    const needle = keyText(query);
    return offers.filter((x) => !needle || x.genU.includes(needle)
      || keyText(x.maker).includes(needle));
  }, [offers, query]);
  const table = useTable(list, columns, sort);
  const toggle = (rows: Offer[], on: boolean) => {
    const next = new Set(selected);
    rows.forEach((x) => (on ? next.add(x.id) : next.delete(x.id)));
    setSelected(next);
  };
  const whole = table.visible.length > 0
    && table.visible.every((x) => selected.has(x.id));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox
          value={query}
          onChange={setQuery}
          placeholder="МНН или завод"
        />
        <span className="mr-auto text-[13px] text-muted-2">
          {num(list.length)} поз.
          {selected.size > 0 && `, выбрано ${num(selected.size)}`}
        </span>
        <ActionButton
          disabled={!list.length}
          onClick={() => (selected.size
            ? setSelected(new Set()) : toggle(list, true))}
        >
          {selected.size ? "Снять выбор" : "Выбрать все"}
        </ActionButton>
        {file.allowed && (
          <ExcelButton
            disabled={!list.length}
            tip="Выбранные строки, а если ничего не выбрано, весь список"
            onClick={() => {
              const rows = selected.size
                ? offers.filter((x) => selected.has(x.id)) : table.sorted;
              file.excel(name, [sheet(rows)], rows.length);
            }}
          />
        )}
      </div>
      <DataTable
        table={table}
        rowKey={(x) => x.id}
        onRow={openCard}
        maxHeight={5000}
        selected={(x) => selected.has(x.id)}
        leadHead={(
          <input
            type="checkbox"
            aria-label="Выбрать страницу"
            className="size-4 accent-fg"
            checked={whole}
            onChange={(e) => toggle(table.visible, e.target.checked)}
          />
        )}
        lead={(x) => (
          <input
            type="checkbox"
            aria-label={`Выбрать № ${x.no}`}
            className="size-4 accent-fg"
            checked={selected.has(x.id)}
            onChange={(e) => toggle([x], e.target.checked)}
          />
        )}
      />
    </div>
  );
}
