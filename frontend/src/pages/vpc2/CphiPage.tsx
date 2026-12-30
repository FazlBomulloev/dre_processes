import { useMemo, useState } from "react";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { PanelSection } from "../../components/ui/SidePanel";
import { EmptyCard } from "../../components/ui/states";
import { Pill, SectionCard, Seg } from "../../components/vpc/insight";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  type MiniRow, MiniTable,
} from "../../components/vpc2/MiniTable";
import { PickList } from "../../components/vpc2/PickList";
import {
  CommonFilters, CountLink, ExcelButton, FilterRow, FilterToggle, Picker,
  SearchBox,
} from "../../components/vpc2/controls";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import {
  type CphiQuery, type CphiTotals, type Cphi, EVENTS, type Factory,
  type FactoryStat, OUTCOMES, buildCphi, cphiView, eventYears,
  factoriesSheet, inYear, periodText, positionsSheet,
} from "../../lib/vpc2/cphi";
import { fmtDay, yearOf } from "../../lib/vpc2/dates";
import { stageDate } from "../../lib/vpc2/model";
import { OC } from "../../lib/vpc2/offerColumns";
import type { Offer } from "../../lib/vpc2/types";
import { jumpTo, keyText, num, pct } from "../../lib/vpc2/util";

const FACTORIES = "cphi-factories";
const PERIODS = [
  { value: "meet", label: "После встречи" },
  { value: "2023", label: "С 2023 года" },
  { value: "all", label: "За всё время" },
] as const;
const INITIAL: CphiQuery = {
  year: [], fresh: false, outcome: [], period: "meet",
};
const TONES: Record<string, "good" | "bad" | "neutral"> = {
  Работаем: "good", "Нет результата": "bad",
};

const COLUMNS: Column<Offer>[] = [
  OC.no, OC.gen, OC.form, OC.dose, OC.country, OC.maker, OC.status,
  OC.statusDate,
  ...EVENTS.map((e): Column<Offer> => ({
    id: e.col, label: e.short, tip: e.label,
    value: (x) => fmtDay(stageDate(x, e.col)),
    sort: (x) => stageDate(x, e.col),
  })),
  OC.bdm, OC.comment,
];

function Outcome({ value }: { value: string | undefined }) {
  if (!value) return <span className="text-faint">—</span>;
  return (
    <span className="whitespace-nowrap">
      <Pill tone={TONES[value] ?? "neutral"}>{value}</Pill>
    </span>
  );
}

export default function CphiPage() {
  const { model, market } = useVpc2();
  const cphi = useMemo(() => buildCphi(model), [model]);
  if (!cphi) {
    return (
      <Page>
        <PageHeader title="CPHI" />
        <EmptyCard
          title="Данные CPHI недоступны"
          description="Список заводов с выставок виден тем, у кого есть доступ к общему разделу ВПЦ."
        />
      </Page>
    );
  }
  return <Content key={market} cphi={cphi} />;
}

function Content({ cphi }: { cphi: Cphi }) {
  const { model, market, filtered, openPanel } = useVpc2();
  const [query, setQuery] = useKept<CphiQuery>("cphi", INITIAL);
  const { built } = model;
  const view = useMemo(
    () => cphiView(cphi, filtered, query, built),
    [cphi, filtered, query, built],
  );
  const { stats, total } = view;
  const period = periodText(cphi, query);
  const change = (patch: Partial<CphiQuery>) =>
    setQuery({ ...query, ...patch });
  const open = (title: string, offers: Offer[]) => openPanel({
    title, width: 1240,
    body: (
      <PickList
        offers={offers}
        columns={COLUMNS}
        sort={{ id: "country", dir: 1 }}
        name="CPHI_позиции"
        sheet={(rows) => positionsSheet(rows, cphi)}
      />
    ),
  });
  const outcomes = (value: string) =>
    stats.filter((s) => s.factory.st === value).length;
  const missing = stats.map((s) => s.factory).filter((f) => !f.vpc.length);
  const count = (rows: Offer[], kind: Offer["kind"]) =>
    num(rows.filter((x) => x.kind === kind).length);

  return (
    <Page maxWidth={1440}>
      <PageHeader
        title="CPHI"
        subtitle={(
          <>
            {market ? `Рынок ${market}` : "Все рынки"},{" "}
            {num(cphi.factories.length)} заводов с выставок, ВПЦ на{" "}
            {fmtDay(built)}
          </>
        )}
      />
      <CommonFilters>
        <FilterRow
          onReset={JSON.stringify(query) === JSON.stringify(INITIAL)
            ? null : () => setQuery(INITIAL)}
        >
          <Picker
            label="Встречались в"
            value={query.year}
            options={cphi.years.map((y) => ({ value: String(y) }))}
            onChange={(year) => change({
              year, fresh: year.length > 0 && query.fresh,
            })}
          />
          {query.year.length > 0 && (
            <FilterToggle
              active={query.fresh}
              onClick={() => change({ fresh: !query.fresh })}
            >
              Только новые, впервые в этом году
            </FilterToggle>
          )}
          <Picker
            label="Итог"
            value={query.outcome}
            options={OUTCOMES.map((value) => ({ value }))}
            onChange={(outcome) => change({ outcome })}
          />
          <Seg
            label="Результаты считать"
            options={PERIODS}
            value={query.period}
            onChange={(next) => change({ period: next })}
          />
        </FilterRow>
      </CommonFilters>
      <Kpis
        cols={5}
        items={[
          {
            label: "Заводов CPHI", value: stats.length,
            note: `есть в ВПЦ ${num(total.known)}, нет ${num(missing.length)}`,
            tip: "Завод ищется в колонке «Производитель» ВПЦ по названию. Нажмите, чтобы увидеть не найденные.",
            onClick: () => openPanel({
              title: "Заводы CPHI, которых нет в ВПЦ", width: 1000,
              body: <Missing factories={missing} />,
            }),
          },
          {
            label: "Итог: работаем", value: outcomes("Работаем"),
            note: OUTCOMES.slice(1)
              .map((v) => `${v.toLowerCase()} ${outcomes(v)}`).join(", "),
            active: query.outcome[0] === "Работаем",
            onClick: () => {
              change({
                outcome: query.outcome[0] === "Работаем" ? [] : ["Работаем"],
              });
              jumpTo(FACTORIES);
            },
          },
          {
            label: "Позиций с этими заводами", value: total.rows.length,
            note: `в работе ${count(total.rows, "active")}, стоп ${count(total.rows, "stopped")}, РУ/Зя ${count(total.rows, "result")}`,
            onClick: () => open("Все позиции с заводами CPHI", total.rows),
          },
          {
            label: "Новых позиций", value: total.created.length, note: period,
            onClick: () => open(`Новые позиции, ${period}`, total.created),
          },
          {
            label: "Позиций с движением", value: total.moved.length,
            note: "появилась дата любого этапа",
            onClick: () => open(`Позиции с движением, ${period}`, total.moved),
          },
        ]}
      />
      <Kpis
        look="card"
        cols={5}
        items={[
          ...EVENTS.map((e, i) => ({
            label: e.label, value: total.events[i].length,
            onClick: () => open(`${e.label}, ${period}`, total.events[i]),
          })),
          {
            label: "Заводов с контрактом", value: total.contracted,
            note: `${pct(total.contracted, total.known)} от найденных в ВПЦ`,
            onClick: () => open(
              `Контракты заводов CPHI, ${period}`, total.events[0],
            ),
          },
        ]}
      />
      <SectionCard
        title="Результаты по годам"
        note="По датам этапов в ВПЦ у заводов CPHI"
      >
        <Years cphi={cphi} rows={total.rows} onOpen={open} />
      </SectionCard>
      <SectionCard
        title="По году встречи"
        note={`Что появилось в ВПЦ после выставки: ${cphi.years
          .map((y) => `${y} с ${fmtDay(cphi.meet(y))}`).join(", ")}. Завод, с которым встречались несколько лет, считается в каждом из них.`}
      >
        <Meetings
          rows={view.meetings.map((r) => ({ ...r, id: `${r.year}` }))}
          onOpen={(r, what, offers) => open(
            `${what} после встречи, заводы CPHI ${r.id}`, offers,
          )}
          onYear={(year) => {
            change({ year: [year], fresh: false });
            jumpTo(FACTORIES);
          }}
        />
      </SectionCard>
      <SectionCard
        title="Новые заводы по году первой встречи"
        note={"Каждый завод считается один раз, в году первой встречи"
          + (view.undated
            ? `. Без года в списке: ${num(view.undated)} заводов` : "")}
      >
        <Meetings
          cumulative
          rows={[
            ...view.fresh.map((r) => ({ ...r, id: `${r.year}` })),
            { ...view.freshTotal, id: "Итого", cumulative: undefined },
          ]}
          onOpen={(r, what, offers) => open(
            r.id === "Итого" ? `${what}, все заводы с первой встречи`
              : `${what} после встречи, новые заводы ${r.id}`, offers,
          )}
          onYear={(year) => {
            change({ year: [year], fresh: true });
            jumpTo(FACTORIES);
          }}
        />
      </SectionCard>
      <div id={FACTORIES} className="scroll-mt-4">
        <Factories cphi={cphi} stats={stats} period={period} onOpen={open} />
      </div>
    </Page>
  );
}

function Years({
  cphi, rows, onOpen,
}: {
  cphi: Cphi;
  rows: Offer[];
  onOpen: (title: string, offers: Offer[]) => void;
}) {
  const { built } = useVpc2().model;
  const years = eventYears(cphi, built);
  const lines = [
    ...EVENTS.map((e) => ({
      label: e.label, of: (x: Offer) => stageDate(x, e.col),
    })),
    { label: "Новых позиций заведено", of: (x: Offer) => x.created },
  ];
  return (
    <MiniTable
      columns={[
        { id: "label", label: "Результат" },
        ...years.map((y) => ({
          id: String(y), num: true,
          label: y === yearOf(built)
            ? `${y} (по ${fmtDay(built).slice(0, 5)})` : y,
        })),
        { id: "total", label: "Итого", num: true, edge: true },
      ]}
      rows={lines.map(({ label, of }): MiniRow => {
        const byYear = years.map((y) => inYear(rows, of, y, built));
        const all = byYear.flat();
        return {
          id: label,
          cells: [
            label,
            ...byYear.map((own, i) => (
              <CountLink
                key={years[i]}
                value={own.length}
                onClick={() => onOpen(`${label}, ${years[i]}`, own)}
              />
            )),
            <CountLink
              key="total"
              value={all.length}
              onClick={() => onOpen(
                `${label}, ${years[0]}–${years.at(-1)}`, all,
              )}
            />,
          ],
        };
      })}
    />
  );
}

interface MeetingLine extends CphiTotals {
  id: string;
  cumulative?: number;
}

function Meetings({
  rows, cumulative = false, onOpen, onYear,
}: {
  rows: MeetingLine[];
  cumulative?: boolean;
  onOpen: (row: MeetingLine, what: string, offers: Offer[]) => void;
  onYear: (year: string) => void;
}) {
  return (
    <MiniTable
      columns={[
        { id: "year", label: cumulative ? "Первая встреча" : "Год CPHI" },
        {
          id: "factories", num: true,
          label: cumulative ? "Новых заводов" : "Заводов",
          tip: "Нажмите на число, чтобы показать эти заводы в таблице ниже",
        },
        ...(cumulative ? [{
          id: "sum", label: "Накопительно", num: true,
          tip: "Сколько всего разных заводов встречено к концу года",
        }] : []),
        { id: "known", label: "Есть в ВПЦ", num: true },
        {
          id: "created", label: "Новых позиций", num: true, edge: true,
          tip: "Заведены в ВПЦ после выставки, по дате создания",
        },
        {
          id: "moved", label: "С движением", num: true,
          tip: "После выставки появилась хоть одна дата этапа",
        },
        ...EVENTS.map((e) => ({
          id: e.col, label: e.short, num: true, tip: e.label,
        })),
        {
          id: "contracted", label: "Заводов с Кк", num: true, edge: true,
          tip: "Подписан хотя бы один контракт после встречи",
        },
      ]}
      rows={rows.map((r): MiniRow => {
        const link = (what: string, offers: Offer[]) => (
          <CountLink
            key={what}
            value={offers.length}
            onClick={() => onOpen(r, what, offers)}
          />
        );
        const total = r.id === "Итого";
        return {
          id: r.id,
          tone: total ? "total" : undefined,
          cells: [
            <b key="year" className="font-semibold">{r.id}</b>,
            total ? num(r.factories) : (
              <CountLink
                key="factories"
                value={r.factories}
                onClick={() => onYear(r.id)}
              />
            ),
            ...(cumulative ? [num(r.cumulative)] : []),
            num(r.known),
            link("Новые позиции", r.created),
            link("Позиции с движением", r.moved),
            ...EVENTS.map((e, i) => link(e.label, r.events[i])),
            num(r.contracted),
          ],
        };
      })}
    />
  );
}

function Factories({
  cphi, stats, period, onOpen,
}: {
  cphi: Cphi;
  stats: FactoryStat[];
  period: string;
  onOpen: (title: string, offers: Offer[]) => void;
}) {
  const { openPanel } = useVpc2();
  const file = useExport();
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const needle = keyText(query);
    return stats.filter(({ factory: f }) => !needle
      || [f.mk, f.c, ...f.vpc].some((v) => keyText(v).includes(needle)));
  }, [stats, query]);
  const count = (
    id: string, label: string, of: (s: FactoryStat) => Offer[], tip?: string,
  ): Column<FactoryStat> => ({
    id, label, tip, num: true, value: (s) => of(s).length,
    cell: (s) => (
      <CountLink
        value={of(s).length}
        onClick={() => onOpen(
          `${s.factory.mk}: ${(tip ?? label).toLowerCase()}`, of(s),
        )}
      />
    ),
  });
  const columns: Column<FactoryStat>[] = [
    {
      id: "mk", label: "Завод", wrap: 190, value: (s) => s.factory.mk,
      cell: ({ factory: f }) => {
        const other = f.vpc.filter((v) => v !== f.mk);
        return (
          <span className="flex flex-col">
            <b className="font-semibold">
              {f.mk}
              {Boolean(f.imp) && (
                <span className="ml-1.5 rounded-[5px] bg-warn-tint px-1.5 py-0.5 text-[11px] text-warn-ink">
                  важный
                </span>
              )}
            </b>
            {other.length > 0 && (
              <span className="text-xs text-faint">
                в ВПЦ: {other.join("; ")}
              </span>
            )}
            {!f.vpc.length && (
              <span className="text-xs text-faint">
                {f.erp === false
                  ? "нет в списке заводов ERP" : "нет позиций в ВПЦ"}
              </span>
            )}
          </span>
        );
      },
    },
    { id: "country", label: "Страна", value: (s) => s.factory.c },
    {
      id: "years", label: "Встречи", value: (s) => s.factory.years.join(", "),
      sort: (s) => s.factory.first, tip: "Годы встреч на CPHI",
    },
    {
      id: "outcome", label: "Итог", value: (s) => s.factory.st,
      sort: (s) => {
        const at = OUTCOMES.indexOf(s.factory.st ?? "");
        return at < 0 ? null : at;
      },
      cell: (s) => <Outcome value={s.factory.st} />,
    },
    {
      id: "fin", label: "Вывод", wrap: 220, value: (s) => s.factory.fin,
    },
    { id: "bdm", label: "БДМ", value: (s) => s.factory.bdm },
    count("rows", "Позиций", (s) => s.rows, "Все позиции"),
    count("active", "В работе", (s) => s.active),
    count("stopped", "Стоп", (s) => s.stopped, "Остановлено"),
    ...EVENTS.map((e, i) => count(
      e.col, e.short, (s) => s.events[i], `${e.label}, ${period}`,
    )),
    count(
      "moved", "С движением", (s) => s.moved,
      `Позиции с движением, ${period}`,
    ),
    count(
      "created", "Новых", (s) => s.created, `Новые позиции, ${period}`,
    ),
    {
      id: "last", label: "Последний результат",
      value: (s) => (s.last ? `${fmtDay(s.last.day)} ${s.last.short}` : ""),
      sort: (s) => s.last?.day,
    },
  ];
  const table = useTable(list, columns, { id: "5Кк", dir: -1 });
  return (
    <SectionCard
      title="Заводы CPHI"
      note={`${num(list.length)} заводов, результаты ${period}. В строке открываются выводы по встречам`}
      right={(
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder="Завод или страна"
          />
          {file.allowed && (
            <ExcelButton
              disabled={!list.length}
              onClick={() => file.excel(
                "CPHI_заводы", [factoriesSheet(table.sorted, cphi, period)],
                list.length,
              )}
            />
          )}
        </div>
      )}
    >
      <DataTable
        table={table}
        rowKey={(s) => s.factory.index}
        onRow={(s) => openPanel({
          title: s.factory.mk,
          eyebrow: [
            s.factory.c, s.factory.bdm && `БДМ ${s.factory.bdm}`,
            s.factory.years.length
              && `встречи CPHI: ${s.factory.years.join(", ")}`,
          ].filter(Boolean).join(", "),
          width: 720,
          body: <Conclusions stat={s} />,
        })}
      />
    </SectionCard>
  );
}

function Conclusions({ stat }: { stat: FactoryStat }) {
  const { openList } = useVpc2();
  const { factory: f, rows } = stat;
  const years = Object.entries(f.concl ?? {}).sort();
  return (
    <>
      <div className="flex flex-col items-start gap-2.5 text-sm">
        <Outcome value={f.st} />
        {f.fin && <b className="font-semibold">{f.fin}</b>}
        {f.rep && keyText(f.rep) !== keyText(f.mk) && (
          <span className="text-faint">В отчётах CPHI: {f.rep}</span>
        )}
      </div>
      {years.map(([year, text]) => (
        <PanelSection key={year} title={`CPHI ${year}`} gap={6}>
          <p className="m-0 whitespace-pre-line text-sm">{text}</p>
        </PanelSection>
      ))}
      {!years.length && (
        <span className="text-sm text-faint">Выводов по годам нет</span>
      )}
      <PanelSection title="В ВПЦ" gap={6}>
        <span className="text-sm">
          <CountLink
            value={rows.length}
            onClick={() => openList(`${f.mk}, все позиции`, rows)}
          />{" "}
          позиций, в работе {num(stat.active.length)}, стоп{" "}
          {num(stat.stopped.length)}, РУ/Зя {num(stat.results.length)}
        </span>
      </PanelSection>
    </>
  );
}

const MISSING: Column<Factory>[] = [
  { id: "mk", label: "Завод", wrap: 180, value: (f) => f.mk },
  { id: "c", label: "Страна", value: (f) => f.c },
  { id: "years", label: "CPHI", value: (f) => f.years.join(", ") },
  {
    id: "erp", label: "В ERP", value: (f) => (f.erp === false ? "нет" : "да"),
    tip: "«Нет»: завода нет в списке ERP, это новый контакт",
  },
  {
    id: "st", label: "Итог", value: (f) => f.st,
    cell: (f) => <Outcome value={f.st} />,
  },
  { id: "fin", label: "Вывод", wrap: 260, value: (f) => f.fin },
];

function Missing({ factories }: { factories: Factory[] }) {
  const table = useTable(factories, MISSING, { id: "mk", dir: 1 });
  return (
    <DataTable table={table} rowKey={(f) => f.index} maxHeight={5000} />
  );
}
