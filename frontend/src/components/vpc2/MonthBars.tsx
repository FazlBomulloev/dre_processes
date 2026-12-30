import { useState } from "react";
import clsx from "clsx";
import { MONTHS, monthTitle, niceTop } from "../../lib/charts";
import { formatInt } from "../../lib/format";
import { MONTH_SERIES, type MonthRow } from "../../lib/vpc2/funnel";
import { Legend } from "../vpc/charts";

export function MonthBars({ months }: { months: MonthRow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceTop(Math.max(1, ...months.flatMap((m) => m.values)));
  const ticks = [4, 3, 2, 1, 0].map((i) => (top / 4) * i);
  const at = hover == null ? null : months[hover];
  return (
    <div className="flex flex-col gap-4">
      <span className="flex flex-wrap gap-3.5 text-xs text-muted-2">
        {MONTH_SERIES.map((s) => (
          <Legend key={s.col} color={s.color} label={s.label} />
        ))}
      </span>
      <div className="overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-[28px_minmax(0,1fr)] gap-x-2 pt-2">
          <div className="flex h-[220px] flex-col justify-between text-right text-[11px] tabular-nums text-muted-2">
            {ticks.map((t) => (
              <span key={t} className="-my-1.5">{formatInt(t)}</span>
            ))}
          </div>
          <div
            className="relative h-[220px]"
            onMouseLeave={() => setHover(null)}
          >
            <div
              aria-hidden
              className="absolute inset-0 flex flex-col justify-between"
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className={t ? "border-t border-dashed border-line-strong/60"
                    : "border-t border-line-strong"}
                />
              ))}
            </div>
            <div className="absolute inset-0 flex items-end gap-1.5">
              {months.map((m, i) => (
                <button
                  key={m.month}
                  type="button"
                  aria-label={`${monthTitle(m.month)}: ${MONTH_SERIES.map((s, k) => `${s.label} ${m.values[k]}`).join(", ")}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className={clsx(
                    "flex h-full flex-1 cursor-default items-end justify-center gap-0.5 rounded-lg border-0 p-0",
                    hover === i ? "bg-accent-tint" : "bg-transparent",
                  )}
                >
                  {MONTH_SERIES.map((s, k) => (
                    <span
                      key={s.col}
                      className="w-[18%] max-w-4 rounded-t-[4px]"
                      style={{
                        height: `${(m.values[k] / top) * 100}%`,
                        minHeight: m.values[k] ? 3 : 0,
                        background: s.color,
                      }}
                    />
                  ))}
                </button>
              ))}
            </div>
            {at && hover != null && (
              <div
                role="tooltip"
                className="pointer-events-none absolute top-2 z-10 flex w-[184px] flex-col gap-1.5 rounded-xl bg-fg px-3.5 py-3 text-xs text-white shadow-pop"
                style={hover >= months.length / 2
                  ? { right: `calc(${((months.length - hover) / months.length) * 100}% + 8px)` }
                  : { left: `calc(${((hover + 1) / months.length) * 100}% + 8px)` }}
              >
                <b className="text-[13px] font-semibold">
                  {monthTitle(at.month)}
                </b>
                {MONTH_SERIES.map((s, k) => (
                  <span key={s.col} className="flex justify-between">
                    <span className="flex items-center gap-1.5">
                      <span
                        className="size-2 rounded-sm"
                        style={{ background: s.color }}
                      />
                      {s.label}
                    </span>
                    <b className="tabular-nums">{at.values[k]}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
          <span />
          <div className="flex gap-1.5 pt-2">
            {months.map((m, i) => {
              const [year, month] = m.month.split("-").map(Number);
              return (
                <span
                  key={m.month}
                  className="flex-1 whitespace-nowrap text-center text-xs text-muted-2"
                >
                  {MONTHS[month - 1]}
                  {months.length <= 12 && (i === 0 || month === 1)
                    && ` ${String(year).slice(2)}`}
                  {months.length > 12 && (i === 0 || month === 1) && (
                    <span className="block font-semibold text-fg">{year}</span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
