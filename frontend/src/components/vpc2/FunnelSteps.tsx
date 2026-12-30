import { type StageStat, type Unit, rowsOf } from "../../lib/vpc2/funnel";
import { ST, stageColor } from "../../lib/vpc2/model";
import type { Offer } from "../../lib/vpc2/types";
import { num, pct } from "../../lib/vpc2/util";
import { StageLabel } from "./tags";

type Open = (title: string, offers: Offer[]) => void;

export function FunnelSteps({
  stages, onOpen,
}: {
  stages: StageStat[];
  onOpen: Open;
}) {
  return (
    <div className="flex flex-col gap-1">
      {stages.map((s) => {
        const { key, name } = ST[s.si];
        const share = s.eligible.length
          ? (s.reached.length / s.eligible.length) * 100 : 0;
        const open = (title: string, units: Unit[]) =>
          onOpen(title, rowsOf(units));
        return (
          <div
            key={key}
            className="grid grid-cols-[180px_minmax(0,1fr)_104px] items-center gap-4 py-0.5 max-md:grid-cols-[52px_minmax(0,1fr)_84px] max-md:gap-2"
          >
            <StageLabel si={s.si} short />
            <span className="flex h-[38px] justify-center">
              <button
                type="button"
                disabled={!s.reached.length}
                data-tip={`${name}: дошли ${num(s.reached.length)} из ${num(s.eligible.length)}, кто начал не позже этого этапа`}
                onClick={() => open(`Дошли до «${key}»`, s.reached)}
                className="tr-soft flex h-full min-w-12 items-center justify-center rounded-lg border-0 p-0 text-[15px] font-semibold tabular-nums text-white hover:brightness-95"
                style={{
                  width: `${Math.max(share, 12)}%`,
                  background: stageColor(s.si),
                }}
              >
                {num(s.reached.length)}
              </button>
            </span>
            <span className="flex flex-col items-start leading-tight">
              <b className="text-[13px] font-semibold tabular-nums">
                {pct(s.reached.length, s.eligible.length)}
              </b>
              {s.stopped.length > 0 && (
                <button
                  type="button"
                  onClick={() => open(`Остановлено на «${key}»`, s.stopped)}
                  className="border-0 bg-transparent p-0 text-xs tabular-nums text-muted-2 hover:text-accent"
                >
                  стоп {num(s.stopped.length)}
                </button>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function StandingNow({
  stages, onOpen,
}: {
  stages: StageStat[];
  onOpen: Open;
}) {
  const rows = stages.map((s) => ({
    si: s.si, units: s.here.filter((u) => u.kind === "active"),
  }));
  const top = Math.max(1, ...rows.map((r) => r.units.length));
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map(({ si, units }) => (
        <button
          key={si}
          type="button"
          disabled={!units.length}
          onClick={() => onOpen(`Сейчас на «${ST[si].key}»`, rowsOf(units))}
          className="tr-soft -mx-2 grid grid-cols-[186px_minmax(0,1fr)_40px] items-center gap-3 rounded-lg border-0 bg-transparent px-2 py-0.5 text-left enabled:hover:bg-canvas max-md:grid-cols-[52px_minmax(0,1fr)_44px]"
        >
          <StageLabel si={si} short />
          <span className="h-[22px] rounded-md bg-canvas">
            <span
              className="block h-full rounded-md"
              style={{
                width: `${(units.length / top) * 100}%`,
                background: stageColor(si),
              }}
            />
          </span>
          <b className="text-right text-sm font-semibold tabular-nums">
            {num(units.length)}
          </b>
        </button>
      ))}
    </div>
  );
}
