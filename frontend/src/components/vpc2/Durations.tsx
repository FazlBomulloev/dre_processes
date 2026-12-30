import { niceTop } from "../../lib/charts";
import type { Duration } from "../../lib/vpc2/funnel";
import { num } from "../../lib/vpc2/util";
import { Legend } from "../vpc/charts";

const GRID =
  "grid grid-cols-[170px_minmax(0,1fr)_92px] items-center gap-4 max-md:grid-cols-[112px_minmax(0,1fr)_88px] max-md:gap-2";

export function Durations({ list }: { list: Duration[] }) {
  const top = niceTop(Math.max(1, ...list.map((d) => d.p75 ?? 0)));
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i);
  const width = (v: number | null) => `${((v ?? 0) / top) * 100}%`;
  const group = (title: string, rows: Duration[]) => (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted-2">{title}</span>
      {rows.map((d) => (
        <div
          key={d.label}
          data-tip={`${d.label}\nПоловина позиций: до ${d.median ?? "—"} дн.\nТри четверти: до ${d.p75 ?? "—"} дн.\nПозиций: ${num(d.count)}`}
          className={GRID}
        >
          <span className="truncate text-[13px]">{d.label}</span>
          <span className="relative h-[18px] rounded-[5px] bg-canvas">
            <span
              className="absolute inset-y-[3px] left-0 rounded-[4px] bg-accent-soft"
              style={{ width: width(d.p75) }}
            />
            <span
              className="absolute inset-y-[3px] left-0 rounded-[4px] bg-accent-bar"
              style={{ width: width(d.median) }}
            />
          </span>
          <span className="whitespace-nowrap text-right text-[13px] tabular-nums">
            <b className="font-semibold">
              {d.median == null ? "—" : num(d.median)}
            </b>
            <span className="text-xs text-muted-2">
              {" / "}{d.p75 == null ? "—" : num(d.p75)} дн.
            </span>
          </span>
        </div>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <span className="flex flex-wrap gap-3.5 text-xs text-muted-2">
        <Legend color="var(--color-accent-bar)" label="половина позиций" />
        <Legend color="var(--color-accent-soft)" label="три четверти" />
      </span>
      {group("Ключевые отрезки", list.filter((d) => d.key))}
      {group("От этапа к этапу", list.filter((d) => !d.key))}
      <div className={`${GRID} text-[11px] tabular-nums text-muted-2`}>
        <span />
        <span className="flex justify-between">
          {ticks.map((t) => <span key={t}>{num(t)}</span>)}
        </span>
        <span />
      </div>
    </div>
  );
}
