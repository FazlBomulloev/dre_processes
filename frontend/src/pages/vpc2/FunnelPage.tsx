import { useMemo } from "react";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { Seg } from "../../components/vpc/insight";
import { FunnelDetails } from "../../components/vpc2/FunnelDetails";
import { FunnelSummary } from "../../components/vpc2/FunnelSummary";
import { PickList } from "../../components/vpc2/PickList";
import {
  CommonFilters, FilterRow, FilterToggle, Picker, Subtitle,
} from "../../components/vpc2/controls";
import { useStored } from "../../hooks/useStored";
import type { Column } from "../../hooks/useTable";
import { useKept, useVpc2 } from "../../hooks/useVpc2";
import {
  fmtDay, isoDay, parseDay, yearOf,
} from "../../lib/vpc2/dates";
import {
  DEFAULT_QUERY, type FunnelQuery, MAIN_COUNTRIES, rangeOf, yearRange,
} from "../../lib/vpc2/funnel";
import { FUNNEL_STAGES, ST, stageName } from "../../lib/vpc2/model";
import { OC } from "../../lib/vpc2/offerColumns";
import type { Offer } from "../../lib/vpc2/types";
import { present, uniq } from "../../lib/vpc2/util";
import { listSheet } from "../../lib/vpc2/xlsx";

const VIEWS = [
  { value: "summary", label: "Для руководителя" },
  { value: "details", label: "Подробно" },
] as const;
const PERIODS = [
  ...[3, 6, 12, 24, 36].map((n) => ({ value: String(n), label: `${n} мес.` })),
  { value: "0", label: "Всё время" },
];
const UNITS = [
  { value: "pos", label: "Позиции" },
  { value: "prod", label: "Продукты" },
] as const;

const COLUMNS: Column<Offer>[] = [
  OC.no, OC.maker, OC.gen, OC.form, OC.dose, OC.country,
  {
    id: "entry", label: "Начали с", tip: "Самый ранний этап с датой в ВПЦ",
    value: (x) => (x.entry ? ST[x.entry.si].key : ""),
    sort: (x) => x.entry?.si,
  },
  {
    id: "entered", label: "Дата входа", value: (x) => fmtDay(x.entry?.day),
    sort: (x) => x.entry?.day,
  },
  OC.status, OC.statusDate, OC.reason, OC.comment,
];

const sheet = (rows: Offer[]) => listSheet(
  "Воронка",
  [
    "№", "Производитель", "МНН", "Форма", "Доза", "Страна", "Начали с",
    "Дата входа", "Статус", "Дата статуса", "Дошли до этапа",
    "Причина (категория)", "Последний комментарий", "Дата комм.", "БДМ",
    "Аналитик",
  ],
  rows.map((x) => [
    Number(x.no) || x.no, x.maker, x.gen, x.form, x.dose, x.country,
    x.entry ? ST[x.entry.si].key : "", fmtDay(x.entry?.day), x.raw,
    fmtDay(x.sd), stageName(x.reached), x.reason, x.cmt, fmtDay(x.cmtd),
    x.bdm, x.an,
  ]),
  [8, 26, 30, 11, 14, 8, 9, 11, 9, 12, 26, 20, 60, 11, 20, 20],
  [12],
);

export default function FunnelPage() {
  const {
    model, market, offers, filtered, filters, setFilters, openPanel,
  } = useVpc2();
  const [query, setQuery] = useKept<FunnelQuery>("funnel", DEFAULT_QUERY);
  const [view, setView] = useStored<(typeof VIEWS)[number]["value"]>(
    "vpc2_funnel_view", "summary",
  );
  const { built } = model;
  const change = (patch: Partial<FunnelQuery>) =>
    setQuery({ ...query, ...patch });
  const years = useMemo(
    () => uniq(offers.map((x) => x.entry && yearOf(x.entry.day))
      .filter(present)).sort((a, b) => b - a),
    [offers],
  );
  const own = query.from != null || query.to != null;
  const year = years.find((y) => {
    const r = yearRange(y, built);
    return own && r.from === query.from && r.to === query.to;
  });
  const range = rangeOf(query, built);
  const country = market ?? filters.country?.[0];
  const quick = MAIN_COUNTRIES.filter((c) =>
    model.ref.portfolio[c] || offers.some((x) => x.country === c));
  const open = (title: string, rows: Offer[]) => openPanel({
    title, width: 1240,
    body: (
      <PickList
        offers={rows}
        columns={COLUMNS}
        sort={{ id: "sd", dir: -1 }}
        name="воронка"
        sheet={sheet}
      />
    ),
  });

  return (
    <Page maxWidth={1440}>
      <PageHeader
        title="Воронка и сроки"
        subtitle={<Subtitle count={filtered.length} />}
      >
        <Seg label="Вид" options={VIEWS} value={view} onChange={setView} />
        {!market && quick.length > 0 && (
          <Seg
            label="Страна"
            options={[
              { value: "", label: "Все" },
              ...quick.map((c) => ({ value: c, label: c })),
            ]}
            value={country ?? ""}
            onChange={(c) => setFilters({ ...filters, country: c ? [c] : [] })}
          />
        )}
        {view === "summary" && (
          <Seg
            label="Считать"
            options={UNITS}
            value={query.unit}
            onChange={(unit) => change({ unit })}
          />
        )}
      </PageHeader>
      <CommonFilters>
        <FilterRow
          onReset={JSON.stringify(query) === JSON.stringify(DEFAULT_QUERY)
            ? null : () => setQuery(DEFAULT_QUERY)}
        >
          <Seg
            label="Вошли в воронку за"
            options={PERIODS}
            value={own ? "" : String(query.months)}
            onChange={(v) =>
              change({ months: Number(v), from: null, to: null })}
          />
          <Picker
            label="Год"
            value={year ? [String(year)] : []}
            options={years.map((y) => ({ value: String(y) }))}
            onChange={([y]) => change(y
              ? yearRange(Number(y), built)
              : { months: DEFAULT_QUERY.months, from: null, to: null })}
          />
          {(["from", "to"] as const).map((side) => (
            <label
              key={side}
              className="flex h-9 items-center gap-2 rounded-full border border-transparent px-3 text-[13px] hover:bg-subtle text-muted focus-within:border-accent focus-within:bg-white"
            >
              {side === "from" ? "с" : "по"}
              <input
                type="date"
                value={isoDay(range[side])}
                onChange={(e) => change({
                  months: 0, ...range, [side]: parseDay(e.target.value),
                })}
                className="border-0 bg-transparent text-fg outline-none"
              />
            </label>
          ))}
          <Picker
            label="Начали с этапа"
            value={query.start == null ? [] : [String(query.start)]}
            options={FUNNEL_STAGES.map((si) => ({
              value: String(si), label: stageName(si),
            }))}
            onChange={([si]) => change({ start: si ? Number(si) : null })}
          />
          <FilterToggle
            active={query.mature}
            tip="Вошли больше полугода назад: успели пройти дальше"
            onClick={() => change({ mature: !query.mature })}
          >
            Только зрелые
          </FilterToggle>
        </FilterRow>
      </CommonFilters>
      {view === "summary"
        ? <FunnelSummary query={query} country={country} onOpen={open} />
        : <FunnelDetails query={query} onOpen={open} />}
    </Page>
  );
}
