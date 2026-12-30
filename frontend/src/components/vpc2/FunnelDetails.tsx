import { useMemo } from "react";
import { useKept, useVpc2 } from "../../hooks/useVpc2";
import { rangeText } from "../../lib/vpc2/dates";
import {
  type FunnelQuery, cohort, durations, funnelTable, monthly, rangeOf,
  reachedContract,
} from "../../lib/vpc2/funnel";
import {
  FUNNEL_STAGES, SI_KK, ST, stageColor, stageName,
} from "../../lib/vpc2/model";
import type { Offer } from "../../lib/vpc2/types";
import { groupBy, num, pct, ranked, countBy } from "../../lib/vpc2/util";
import { SectionCard, Seg } from "../vpc/insight";
import { Bars } from "./Bars";
import { Kpis } from "./Kpis";
import { Durations } from "./Durations";
import { LineChart } from "./LineChart";
import { MonthBars } from "./MonthBars";
import { type MiniRow, MiniTable, Share } from "./MiniTable";
import { CountLink } from "./controls";
import { StageLabel } from "./tags";

const REASON_PALETTE = [
  "var(--color-bad)", "oklch(0.76 0.15 75)", "var(--color-st-work)",
  "oklch(0.6 0.13 300)", "var(--color-st-contract)",
];
const NO_COMMENT = "Без комментария";
const REASON_REST = "var(--color-faint)";

const SPANS = [
  { value: "12", label: "12 мес." },
  { value: "24", label: "24 мес." },
  { value: "36", label: "36 мес." },
  { value: "60", label: "60 мес." },
] as const;

export function FunnelDetails({
  query, onOpen,
}: {
  query: FunnelQuery;
  onOpen: (title: string, offers: Offer[]) => void;
}) {
  const { filtered, model } = useVpc2();
  const [span, setSpan] = useKept<(typeof SPANS)[number]["value"]>(
    "funnel-span", "12",
  );
  const { built } = model;
  const known = useMemo(
    () => filtered.filter((x) => x.kind !== "unknown"), [filtered],
  );
  const rows = useMemo(
    () => cohort(known, query, built), [known, query, built],
  );
  const spans = useMemo(() => durations(rows), [rows]);
  const months = useMemo(
    () => monthly(known, built, Number(span)), [known, built, span],
  );
  const period = rangeText(rangeOf(query, built));
  const open = (title: string, offers: Offer[]) =>
    onOpen(`${title}, вошли ${period}`, offers);

  const entries = groupBy(rows, (x) => x.entry!.si);
  const stages = FUNNEL_STAGES.filter((si) => entries.has(si));
  const kind = (k: Offer["kind"]) => rows.filter((x) => x.kind === k);
  const [results, stopped, active, inactive] = [
    kind("result"), kind("stopped"), kind("active"), kind("inactive"),
  ];
  const contract = reachedContract(rows);
  const undated = known.filter((x) => !x.entry).length;
  const share = (list: Offer[]) =>
    `${pct(list.length, rows.length)} от вошедших`;
  const reasons = groupBy(stopped, (x) => x.reason);
  const palette = useMemo(() => new Map(
    ranked(countBy(
      model.offers.filter((x) => x.kind === "stopped"), (x) => x.reason,
    )).filter(([reason]) => reason !== NO_COMMENT).map(([reason], i) => [
      reason, REASON_PALETTE[i] ?? REASON_REST,
    ]),
  ), [model]);
  const causes = ranked(countBy(stopped, (x) => x.reason));

  return (
    <>
      <Kpis
        cols={inactive.length ? 6 : 5}
        items={[
          {
            label: "Вошли в воронку", value: rows.length,
            note: stages
              .map((si) => `${ST[si].key}: ${num(entries.get(si)!.length)}`)
              .join(", "),
            onClick: () => open("Все вошедшие", rows),
          },
          {
            label: "Дошли до контракта", value: contract.done.length,
            note: `${pct(contract.done.length, contract.total)} от вошедших не позже ${ST[SI_KK].key}`,
            onClick: () => open("Дошли до контракта", contract.done),
          },
          {
            label: "Результат: РУ или заявка", value: results.length,
            note: share(results), tone: "good",
            onClick: () => open("Результат: РУ или заявка", results),
          },
          {
            label: "Остановлено", value: stopped.length, note: share(stopped),
            onClick: () => open("Остановленные", stopped),
          },
          {
            label: "Ещё в работе", value: active.length, note: share(active),
            onClick: () => open("Ещё в работе", active),
          },
          ...(inactive.length ? [{
            label: "Неактуальные (NКк)", value: inactive.length,
            note: "контракт подписан, не в работе",
            onClick: () => open("Неактуальные контракты", inactive),
          }] : []),
        ]}
      />
      <SectionCard
        title="Воронка по этапу входа"
        note={`${num(rows.length)} позиций вошли ${period}${undated ? `. Без дат этапов, не в расчёте: ${num(undated)}` : ""}`}
      >
        {rows.length ? (
          <StageGrid
            rows={rows}
            stages={stages}
            entries={entries}
            onOpen={open}
          />
        ) : <Empty />}
      </SectionCard>
      <div className="grid grid-cols-2 gap-5 max-lg:grid-cols-1">
        <SectionCard
          title="Почему остановили"
          note="По последнему комментарию"
        >
          <div className="max-h-[520px] overflow-y-auto">
            <Bars
              items={causes.map(
                ([reason, value]) => ({
                  id: reason, label: reason, value, tip: reason,
                  note: pct(value, stopped.length),
                  color: palette.get(reason) ?? "var(--color-line-strong)",
                }),
              )}
              onPick={(item) => open(
                `Остановлено: ${item.id}`, reasons.get(item.id)!,
              )}
            />
          </div>
        </SectionCard>
        <SectionCard
          title="Сроки между этапами"
          note="Сколько дней проходит от этапа к этапу"
        >
          <Durations list={spans} />
        </SectionCard>
      </div>
      <SectionCard
        title="Динамика по месяцам"
        note="Сколько позиций дошло до этапа в каждом месяце. Без текущего месяца"
        right={(
          <Seg
            label="Период графика"
            options={SPANS}
            value={span}
            onChange={setSpan}
          />
        )}
      >
        {months.length > 24
          ? <LineChart months={months} /> : <MonthBars months={months} />}
      </SectionCard>
    </>
  );
}

export function Empty() {
  return (
    <span className="py-8 text-center text-sm text-faint">
      Нет позиций, вошедших в воронку за этот период
    </span>
  );
}

function StageGrid({
  rows, stages, entries, onOpen,
}: {
  rows: Offer[];
  stages: number[];
  entries: Map<number, Offer[]>;
  onOpen: (title: string, offers: Offer[]) => void;
}) {
  const groups = stages.length > 1 ? stages : [];
  const link = (title: string, list: Offer[]) => (
    <CountLink
      key={title}
      value={list.length}
      onClick={() => onOpen(title, list)}
    />
  );
  const table = funnelTable(rows, groups).map((r): MiniRow => {
    const key = ST[r.si].key;
    return {
      id: key,
      cells: [
        <StageLabel key="stage" si={r.si} />,
        ...groups.map((g) => {
          const list = r.byEntry.get(g);
          return list
            ? link(`Начали с «${ST[g].key}», дошли до «${key}»`, list)
            : <span key={g} className="text-faint">—</span>;
        }),
        link(`Дошли до «${key}»`, r.reached),
        <Share
          key="share"
          value={r.reached.length}
          total={r.eligible}
          large
          color={stageColor(r.si)}
        />,
        pct(r.reached.length, r.eligible),
        r.fromPrevious
          ? pct(r.fromPrevious.done, r.fromPrevious.total) : "—",
        link(`Сейчас на «${key}»`, r.here),
        link(`Остановлено на «${key}»`, r.stopped),
        pct(r.stopped.length, r.reached.length),
      ],
    };
  });
  return (
    <MiniTable
      columns={[
        { id: "stage", label: "Этап" },
        ...groups.map((g) => ({
          id: `from${g}`, label: `с ${ST[g].key}`, num: true,
          tip: `Начали с этапа «${stageName(g)}»`,
        })),
        {
          id: "reached", label: "Дошли", num: true,
          edge: groups.length > 0,
          tip: "Среди начавших не позже этого этапа",
        },
        { id: "share", label: "", width: 120 },
        {
          id: "entered", label: "% от входа", num: true,
          tip: "Дошли / начали не позже этого этапа",
        },
        {
          id: "previous", label: "Из пред. этапа", num: true,
          tip: "Дошли до этого этапа / дошли до предыдущего",
        },
        { id: "here", label: "Сейчас здесь", num: true, edge: true },
        { id: "stopped", label: "Остановлено здесь", num: true },
        {
          id: "stops", label: "% стоп", num: true,
          tip: "Остановлено на этапе / дошли до этапа",
        },
      ]}
      rows={[
        ...(groups.length ? [{
          id: "all", tone: "total" as const,
          cells: [
            "Вошли в воронку",
            ...groups.map((g) =>
              link(`Начали с «${ST[g].key}»`, entries.get(g)!)),
            link("Все вошедшие", rows), "", "", "", "", "", "",
          ],
        }] : []),
        ...table,
      ]}
    />
  );
}
