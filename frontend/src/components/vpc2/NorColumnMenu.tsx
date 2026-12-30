import { useState } from "react";
import clsx from "clsx";
import { useOutsideClose } from "../../hooks/useDismiss";
import { formatInt } from "../../lib/format";
import {
  type ColumnFilter, type NorField, type NorQuery, isResult,
} from "../../lib/vpc2/nor";
import { ActionButton } from "./controls";

const WIDTH = 300;
const EDGE = 12;
const MODES = [
  { value: undefined, label: "Все" },
  { value: "filled", label: "Только с ТМ" },
  { value: "empty", label: "Без ТМ или нет позиции" },
] as const;

function place(anchor: HTMLElement) {
  const at = anchor.getBoundingClientRect();
  const zoom = at.width / anchor.offsetWidth || 1;
  const right = window.innerWidth - (WIDTH * zoom) - EDGE;
  const below = window.innerHeight - at.bottom;
  const up = below < 360 && at.top > below;
  return {
    width: WIDTH,
    left: Math.max(EDGE, Math.min(at.left, right)) / zoom,
    ...(up
      ? { bottom: (window.innerHeight - at.top + 6) / zoom }
      : { top: (at.bottom + 6) / zoom }),
  };
}

export function NorColumnMenu({
  country, field, anchor, options, filter, sort, onSort, onFilter, onClose,
}: {
  country: string;
  field: NorField;
  anchor: HTMLElement;
  options: [string, number][];
  filter: ColumnFilter | undefined;
  sort: NorQuery["sort"];
  onSort: (dir: 1 | -1 | 0) => void;
  onFilter: (filter: ColumnFilter | null) => void;
  onClose: () => void;
}) {
  const ref = useOutsideClose<HTMLDivElement>(true, onClose);
  const [style] = useState(() => place(anchor));
  const status = field === "status";
  const current = sort?.country === country && sort.field === field
    ? sort.dir : 0;
  const chosen = new Set(filter?.statuses ?? options.map(([v]) => v));

  const setStatuses = (next: string[]) =>
    onFilter(next.length === options.length ? null : { statuses: next });
  const setText = (patch: ColumnFilter) => {
    const next = { ...filter, ...patch };
    onFilter(next.text || next.mode ? next : null);
  };
  const order = status
    ? ["↑ от выборки к заявке", "↓ от заявки к выборке"]
    : ["↑ от А до Я", "↓ от Я до А"];

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`${country}: сортировка и фильтр`}
      style={style}
      className="anim-pop fixed z-50 flex flex-col gap-2.5 rounded-2xl bg-white p-3.5 text-sm shadow-pop"
    >
      <b className="font-semibold">
        {country}, {status ? "статус" : "ТМ (ENG)"}
      </b>
      <div className="flex flex-col">
        {([1, -1] as const).map((dir, i) => (
          <button
            key={dir}
            type="button"
            aria-pressed={current === dir}
            onClick={() => onSort(current === dir ? 0 : dir)}
            className={clsx(
              "tr-soft rounded-lg border-0 px-2.5 py-1.5 text-left text-[13px] hover:bg-subtle",
              current === dir
                ? "bg-accent-tint font-semibold text-accent" : "bg-transparent",
            )}
          >
            {order[i]}
          </button>
        ))}
      </div>
      {status ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <ActionButton onClick={() => onFilter(null)}>Все</ActionButton>
            <ActionButton onClick={() => onFilter({ statuses: [] })}>
              Снять
            </ActionButton>
            <ActionButton
              onClick={() => setStatuses(
                options.map(([v]) => v).filter(isResult),
              )}
            >
              Р, Р-, Зя
            </ActionButton>
          </div>
          <div className="flex max-h-56 flex-col overflow-y-auto">
            {options.map(([value, count]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-subtle"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-fg"
                  checked={chosen.has(value)}
                  onChange={(e) => setStatuses(
                    options.map(([v]) => v).filter((v) =>
                      (v === value ? e.target.checked : chosen.has(v))),
                  )}
                />
                <span className="flex-1">{value}</span>
                <span className="text-xs tabular-nums text-faint">
                  {formatInt(count)}
                </span>
              </label>
            ))}
          </div>
        </>
      ) : (
        <>
          <input
            autoFocus
            aria-label="ТМ содержит"
            placeholder="ТМ содержит…"
            value={filter?.text ?? ""}
            onChange={(e) => setText({ text: e.target.value })}
            className="h-9 rounded-ctl border border-line-strong px-3 text-[13px] outline-none focus:border-accent"
          />
          {MODES.map((m) => (
            <label
              key={m.label}
              className="flex cursor-pointer items-center gap-2 px-1 text-[13px]"
            >
              <input
                type="radio"
                name="tm-mode"
                className="size-4 accent-fg"
                checked={filter?.mode === m.value}
                onChange={() => setText({ mode: m.value })}
              />
              {m.label}
            </label>
          ))}
        </>
      )}
      <ActionButton primary onClick={onClose}>Готово</ActionButton>
    </div>
  );
}
