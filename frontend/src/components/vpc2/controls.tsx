import { type ReactNode, useMemo, useState } from "react";
import { Check, ChevronDown, Download, Search, X } from "lucide-react";
import clsx from "clsx";
import { useOutsideClose } from "../../hooks/useDismiss";
import { formatInt } from "../../lib/format";
import { FILTERS, type Option, applyFilters, optionsOf } from "../../lib/vpc2/filters";
import { useVpc2 } from "../../hooks/useVpc2";
import { formatDate } from "../../lib/format";
import { isoDay } from "../../lib/vpc2/dates";

const VISIBLE = 200;

export function Picker({
  label, options, value, onChange, multi = false, clearable = true,
}: {
  label: string;
  options: Option[] | (() => Option[]);
  value: string[];
  onChange: (value: string[]) => void;
  multi?: boolean;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useOutsideClose<HTMLDivElement>(open, () => setOpen(false));
  const list = useMemo(
    () => (Array.isArray(options) ? options : open ? options() : []),
    [options, open],
  );
  const chosen = new Set(value);
  const nameOf = (v: string) => list.find((o) => o.value === v)?.label ?? v;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (needle
      ? list.filter((o) =>
        (o.label ?? o.value).toLowerCase().includes(needle))
      : list
    ).slice(0, VISIBLE);
  }, [list, query]);

  const pick = (v: string) => {
    if (multi) {
      onChange(chosen.has(v) ? value.filter((x) => x !== v) : [...value, v]);
      return;
    }
    onChange([v]);
    setOpen(false);
    setQuery("");
  };
  const text = value.length > 1
    ? `${nameOf(value[0])} +${value.length - 1}`
    : value.length ? nameOf(value[0]) : "";
  const active = value.length > 0 && clearable;

  return (
    <div ref={ref} className="relative">
      <span
        className={clsx(
          "tr-soft flex h-9 items-center rounded-full border text-[13px]",
          active
            ? "border-fg bg-fg pr-1 text-white"
            : open
              ? "border-transparent bg-subtle text-fg"
              : "border-transparent text-muted hover:bg-subtle hover:text-fg",
        )}
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex h-full max-w-[280px] items-center gap-1.5 rounded-full border-0 bg-transparent px-3.5 text-inherit"
        >
          <span className={active ? "text-white/70" : undefined}>{label}</span>
          {text && (
            <b
              className={clsx(
                "truncate font-semibold", !active && "text-fg",
              )}
              title={value.map(nameOf).join(", ")}
            >
              {text}
            </b>
          )}
          {!active && (
            <ChevronDown
              size={12}
              strokeWidth={2.6}
              className={clsx("tr-soft text-faint", open && "rotate-180")}
            />
          )}
        </button>
        {active && (
          <button
            type="button"
            aria-label={`Сбросить «${label}»`}
            onClick={() => onChange([])}
            className="tr-soft -ml-2 flex size-7 items-center justify-center rounded-full border-0 bg-transparent text-white/70 hover:bg-white/15 hover:text-white"
          >
            <X size={13} />
          </button>
        )}
      </span>
      {open && (
        <div className="anim-pop absolute left-0 top-[calc(100%+6px)] z-30 flex w-[300px] flex-col rounded-2xl bg-white p-1.5 shadow-pop">
          {list.length > 8 && (
            <label className="mb-1 flex items-center gap-2 rounded-[10px] bg-subtle px-3">
              <Search size={14} className="text-faint" />
              <input
                autoFocus
                aria-label={`Найти: ${label}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Найти…"
                className="h-9 w-full border-0 bg-transparent text-sm outline-none"
              />
            </label>
          )}
          <div className="flex max-h-[320px] flex-col overflow-y-auto">
            {shown.length === 0 && (
              <span className="px-3 py-2.5 text-sm text-faint">
                Ничего не найдено
              </span>
            )}
            {shown.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={chosen.has(o.value)}
                onClick={() => pick(o.value)}
                className={clsx(
                  "tr-soft flex items-center gap-2.5 rounded-[10px] border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-subtle",
                  chosen.has(o.value) && "font-semibold",
                )}
              >
                {multi && (
                  <span
                    className={clsx(
                      "flex size-4 shrink-0 items-center justify-center rounded-[5px] border",
                      chosen.has(o.value)
                        ? "border-fg bg-fg text-white"
                        : "border-line-strong",
                    )}
                  >
                    {chosen.has(o.value) && <Check size={11} strokeWidth={3} />}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate" title={o.label ?? o.value}>
                  {o.label ?? o.value}
                </span>
                {o.count != null && (
                  <span className="shrink-0 text-xs font-normal tabular-nums text-faint">
                    {formatInt(o.count)}
                  </span>
                )}
              </button>
            ))}
            {list.length > shown.length && shown.length === VISIBLE && (
              <span className="px-3 py-2 text-xs text-faint">
                Показаны первые {VISIBLE}, уточните поиск
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SearchBox({
  value, onChange, placeholder, wide = false, autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  wide?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <label
      className={clsx(
        "tr-soft flex items-center gap-2 rounded-full border border-transparent bg-subtle px-3.5 focus-within:border-accent focus-within:bg-white hover:bg-seg",
        wide ? "h-11 w-[360px] max-w-full" : "h-9 w-[200px]",
      )}
    >
      <Search size={14} className="shrink-0 text-faint" />
      <input
        value={value}
        autoFocus={autoFocus}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={clsx(
          "w-full min-w-0 border-0 bg-transparent outline-none",
          wide ? "text-sm" : "text-[13px]",
        )}
      />
      {value && (
        <button
          type="button"
          aria-label="Очистить"
          onClick={() => onChange("")}
          className="flex border-0 bg-transparent p-0 text-faint hover:text-fg"
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
}

interface RowProps {
  children: ReactNode;
  onReset?: (() => void) | null;
}

export function FilterPanel({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Фильтры"
      className="relative z-20 flex flex-col gap-1.5 rounded-card bg-surface p-2"
    >
      {children}
    </div>
  );
}

export function FilterRow({ children, onReset }: RowProps) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-line [&+&]:border-t [&+&]:pt-1.5">
      {children}
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="tr-soft h-9 border-0 bg-transparent px-2 text-[13px] text-accent hover:text-accent-hover"
        >
          Сбросить
        </button>
      )}
    </div>
  );
}

export function Toolbar(props: RowProps) {
  return <FilterPanel><FilterRow {...props} /></FilterPanel>;
}

export function FilterToggle({
  active, onClick, tip, children,
}: {
  active: boolean;
  onClick: () => void;
  tip?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-tip={tip}
      onClick={onClick}
      className={clsx(
        "tr-soft h-9 rounded-full border-0 px-3.5 text-[13px]",
        active
          ? "bg-fg font-medium text-white"
          : "bg-transparent text-muted hover:bg-subtle hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

export function CommonFilters({ children }: { children?: ReactNode }) {
  const { offers, filters, setFilters, market } = useVpc2();
  const defs = FILTERS.filter((f) => !(market && f.id === "country"));
  const used = defs.some((f) => filters[f.id]?.length);
  return (
    <FilterPanel>
      <FilterRow onReset={used ? () => setFilters({}) : null}>
        {defs.map((f) => (
          <Picker
            key={f.id}
            label={f.label}
            multi={f.multi}
            value={filters[f.id] ?? []}
            options={() => optionsOf(
              applyFilters(offers, filters, f.id), f.of, f.byName,
            )}
            onChange={(value) => setFilters({ ...filters, [f.id]: value })}
          />
        ))}
      </FilterRow>
      {children}
    </FilterPanel>
  );
}

export function Chip({
  children, onRemove,
}: {
  children: ReactNode;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="tr-soft flex items-center gap-1.5 rounded-full border-0 bg-accent-tint px-3 py-1.5 text-[13px] font-medium text-accent hover:bg-accent-soft"
    >
      {children}
      <X size={13} />
    </button>
  );
}

export function ActionButton({
  children, onClick, primary = false, disabled = false, icon, tip,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  tip?: string;
}) {
  return (
    <button
      type="button"
      data-tip={tip}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "tr-soft flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border-0 px-3.5 text-[13px] font-medium disabled:cursor-default disabled:opacity-50",
        primary
          ? "bg-accent text-white hover:bg-accent-hover"
          : "bg-subtle text-fg hover:bg-seg",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function ExcelButton({
  onClick, label = "Excel", disabled = false, tip,
}: {
  onClick: () => void;
  label?: string;
  disabled?: boolean;
  tip?: string;
}) {
  return (
    <ActionButton
      primary
      disabled={disabled}
      onClick={onClick}
      tip={tip}
      icon={<Download size={14} />}
    >
      {label}
    </ActionButton>
  );
}

export function Subtitle({ count }: { count?: number }) {
  const { model, market, offers } = useVpc2();
  return (
    <>
      {market ? `Рынок ${market}` : "Все рынки"}
      {", "}{formatInt(count ?? offers.length)} позиций
      {", данные на "}{formatDate(isoDay(model.built))}
    </>
  );
}

export function CountLink({
  value, onClick,
}: {
  value: number;
  onClick: () => void;
}) {
  if (!value) return <span className="text-faint">0</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-0 bg-transparent p-0 font-semibold tabular-nums text-fg hover:text-accent hover:underline"
    >
      {formatInt(value)}
    </button>
  );
}
