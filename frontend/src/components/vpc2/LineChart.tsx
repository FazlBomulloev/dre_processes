import { useState } from "react";
import { MONTHS, monthTitle, niceTop } from "../../lib/charts";
import { formatInt } from "../../lib/format";
import { MONTH_SERIES, type MonthRow } from "../../lib/vpc2/funnel";
import { Legend } from "../vpc/charts";

const HEIGHT = 240;
const LABELS = 12;

export function LineChart({ months }: { months: MonthRow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceTop(Math.max(1, ...months.flatMap((m) => m.values)));
  const ticks = [4, 3, 2, 1, 0].map((i) => (top / 4) * i);
  const last = months.length - 1;
  const x = (i: number) => (i / last) * 100;
  const y = (v: number) => (1 - v / top) * 100;
  const step = Math.ceil(months.length / LABELS);
  const at = hover == null ? null : months[hover];

  return (
    <div className="flex flex-col gap-4">
      <span className="flex flex-wrap gap-3.5 text-xs text-muted-2">
        {MONTH_SERIES.map((s) => (
          <Legend key={s.col} color={s.color} label={s.label} />
        ))}
      </span>
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[720px] grid-cols-[36px_minmax(0,1fr)] gap-x-2.5 pr-7 pt-2">
          <div
            className="flex flex-col justify-between text-right text-[11px] tabular-nums text-muted-2"
            style={{ height: HEIGHT }}
          >
            {ticks.map((t) => (
              <span key={t} className="-my-1.5">{formatInt(t)}</span>
            ))}
          </div>
          <div
            className="relative"
            style={{ height: HEIGHT }}
            onMouseLeave={() => setHover(null)}
            onMouseMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const part = (e.clientX - box.left) / box.width;
              setHover(Math.min(last, Math.max(0, Math.round(part * last))));
            }}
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
            <svg
              role="img"
              aria-label="Динамика по месяцам"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {MONTH_SERIES.map((s, k) => (
                <polyline
                  key={s.col}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  points={months.map((m, i) =>
                    `${x(i)},${y(m.values[k])}`).join(" ")}
                />
              ))}
            </svg>
            {at && hover != null && (
              <>
                <span
                  aria-hidden
                  className="absolute inset-y-0 w-px bg-faint"
                  style={{ left: `${x(hover)}%` }}
                />
                {MONTH_SERIES.map((s, k) => (
                  <span
                    key={s.col}
                    aria-hidden
                    className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
                    style={{
                      left: `${x(hover)}%`, top: `${y(at.values[k])}%`,
                      background: s.color,
                    }}
                  />
                ))}
                <div
                  role="tooltip"
                  className="pointer-events-none absolute top-2 z-10 flex w-[190px] flex-col gap-1.5 rounded-xl bg-fg px-3.5 py-3 text-xs text-white shadow-pop"
                  style={hover > last / 2
                    ? { right: `calc(${100 - x(hover)}% + 12px)` }
                    : { left: `calc(${x(hover)}% + 12px)` }}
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
              </>
            )}
          </div>
          <span />
          <div className="relative h-6">
            {months.map((m, i) => {
              if ((last - i) % step) return null;
              const [year, month] = m.month.split("-");
              return (
                <span
                  key={m.month}
                  className="absolute top-2 -translate-x-1/2 whitespace-nowrap text-xs text-muted-2"
                  style={{ left: `${x(i)}%` }}
                >
                  {MONTHS[Number(month) - 1]} {year.slice(2)}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
