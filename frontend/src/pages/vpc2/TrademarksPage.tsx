import { useDeferredValue, useMemo } from "react";
import clsx from "clsx";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { SectionCard } from "../../components/vpc/insight";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  ActionButton, ExcelButton, Picker, SearchBox, Subtitle, Toolbar,
} from "../../components/vpc2/controls";
import { OfferChip } from "../../components/vpc2/tags";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import { STATE_COLORS } from "../../lib/vpc";
import { optionsOf } from "../../lib/vpc2/filters";
import {
  type TmQuery, type Trademark, trademarkIndex, trademarks,
} from "../../lib/vpc2/trademarks";
import { num, short, uniq } from "../../lib/vpc2/util";
import { listSheet } from "../../lib/vpc2/xlsx";

const MIX = [
  { value: "mono", label: "Только монопрепарат" },
  { value: "combo", label: "Только комбинации" },
];
const STATUSES = [
  { value: "live", label: "Действующие: в работе и с РУ" },
  { value: "ru", label: "Только с РУ" },
  { value: "all", label: "Все, включая остановленные" },
];
const MATRIX = 60;

export default function TrademarksPage() {
  const { model, market, openCard, openList } = useVpc2();
  const file = useExport();
  const initial: TmQuery = {
    gen: "", tm: "", mix: [], dru: [], country: [], group: [],
    status: ["live"], target: market ? [market] : [],
  };
  const [query, setQuery] = useKept<TmQuery>("trademarks", initial);
  const lazy = useDeferredValue(query);
  const change = (patch: Partial<TmQuery>) => setQuery({ ...query, ...patch });
  const all = model.offers;
  const index = useMemo(() => trademarkIndex(all), [all]);
  const { list, rows, unnamed } = useMemo(
    () => trademarks(all, lazy, index), [all, lazy, index],
  );
  const target = lazy.target[0];
  const country = lazy.country[0];

  const columns = useMemo<Column<Trademark>[]>(() => [
    {
      id: "name", label: "ТМ", wrap: 150, value: (t) => t.name,
      cell: (t) => (
        <span className="flex flex-col">
          <b className="font-semibold">{t.ru.join(" / ") || t.en.join(" / ")}</b>
          {t.ru.length > 0 && t.en.length > 0 && (
            <span className="text-xs text-faint">{t.en.join(" / ")}</span>
          )}
        </span>
      ),
    },
    {
      id: "gens", label: "МНН", wrap: 180, value: (t) => t.gens.join("; "),
      cell: (t) => (
        <span className="flex flex-col">
          {t.gens.join("; ")}
          {t.otherGens.length > 0 && (
            <span
              className="tip-u w-max text-xs text-warn-ink"
              data-tip={`Эта ТМ в базе используется и для: ${t.otherGens.join("; ")}`}
            >
              ещё {t.otherGens.length} МНН под этой ТМ
            </span>
          )}
        </span>
      ),
    },
    {
      id: "forms", label: "Форма, доза", wrap: 150,
      value: (t) => t.forms.join("; "),
      cell: (t) => (
        <span title={t.forms.join("; ")}>{short(t.forms.join("; "), 90)}</span>
      ),
    },
    {
      id: "dru", label: "ДРУ", wrap: 90,
      value: (t) => t.drus.map(([d]) => d).join(", "),
      cell: (t) => t.drus.map(([d], i) => (
        <span key={d}>
          <span className="whitespace-nowrap">{d}</span>
          {i < t.drus.length - 1 && ", "}
        </span>
      )),
      tip: "Держатель регистрационного удостоверения",
    },
    {
      id: "ru", label: "Стран с РУ", num: true, value: (t) => t.registered,
      tip: "Р, Р-, Зя",
    },
    { id: "all", label: "Всего стран", num: true, value: (t) => t.best.size },
    {
      id: "countries", label: "Страны и статус", wrap: 240,
      value: (t) => [...t.best.values()]
        .map((x) => `${x.country} ${x.raw} (${x.dru})`).join("; "),
      sort: (t) => t.best.size,
      cell: (t) => (
        <span className="flex flex-wrap gap-1">
          {[...t.best.values()]
            .sort((a, b) =>
              Number(b.kind === "result") - Number(a.kind === "result")
              || a.country.localeCompare(b.country))
            .map((x) => (
              <OfferChip
                key={x.id}
                offer={x}
                marked={x.country === target || x.country === country}
                tip={[
                  `${x.country}: ${x.raw}, ДРУ ${x.dru}`,
                  [x.gen, x.form, x.dose].join(" "), x.maker,
                ].join("\n")}
                onOpen={openCard}
              />
            ))}
        </span>
      ),
    },
    ...(target ? [{
      id: "target", label: `В ${target}`,
      value: (t: Trademark) => (t.busy
        ? `занята: ${t.busy.offer.raw}` : "свободна"),
      sort: (t: Trademark) => (t.busy ? 1 : 0),
      cell: (t: Trademark) => <Busy tm={t} target={target} />,
    }] : []),
    {
      id: "makers", label: "Завод", wrap: 140,
      value: (t) => t.makers.join("; "),
    },
  ], [target, country, openCard]);
  const table = useTable(list, columns, { id: "ru", dir: -1 });
  const drus = uniq(rows.map((x) => x.dru).filter((d) => d !== "—"));

  return (
    <Page maxWidth={1440}>
      <PageHeader
        title="Торговые марки"
        subtitle={<Subtitle count={all.length} />}
      />
      <Toolbar
        onReset={JSON.stringify(query) === JSON.stringify(initial)
          ? null : () => setQuery(initial)}
      >
        <SearchBox
          value={query.gen}
          onChange={(gen) => change({ gen })}
          placeholder="МНН"
        />
        <SearchBox
          value={query.tm}
          onChange={(tm) => change({ tm })}
          placeholder="ТМ, рус. или англ."
        />
        <Picker
          label="Целевая страна"
          value={query.target}
          options={() => optionsOf(all, (x) => x.country)}
          onChange={(next) => change({ target: next })}
        />
        <Picker
          label="Статусы"
          clearable={false}
          value={query.status}
          options={STATUSES}
          onChange={(status) => change({ status })}
        />
        <Picker
          label="Состав"
          value={query.mix}
          options={MIX}
          onChange={(mix) => change({ mix })}
        />
        <Picker
          label="ДРУ"
          value={query.dru}
          options={() => optionsOf(all, (x) => x.dru)}
          onChange={(dru) => change({ dru })}
        />
        <Picker
          label="Страна"
          value={query.country}
          options={() => optionsOf(all, (x) => x.country)}
          onChange={(next) => change({ country: next })}
        />
        <Picker
          label="Группа форм"
          value={query.group}
          options={() => optionsOf(all, (x) => x.fg)}
          onChange={(group) => change({ group })}
        />
      </Toolbar>
      <Kpis
        cols={target ? 6 : 5}
        items={[
          {
            label: "Торговых марок", value: list.length,
            note: `${num(rows.length)} позиций`,
          },
          { label: "МНН", value: uniq(rows.map((x) => x.gen)).length },
          { label: "Стран", value: uniq(rows.map((x) => x.country)).length },
          {
            label: "ДРУ", value: drus.length, note: drus.slice(0, 5).join(", "),
          },
          ...(target ? [{
            label: `Свободны в ${target}`, tone: "good" as const,
            value: list.filter((t) => !t.busy).length,
            note: "ТМ там ещё не используется",
          }] : []),
          { label: "Позиций без ТМ", value: unnamed, note: "в список не попали" },
        ]}
      />
      <SectionCard
        title="Список марок"
        note="Сначала марки с РУ в большем числе стран"
        right={file.allowed && (
          <div className="flex gap-2">
            <ActionButton
              onClick={() => file.csv("ТМ_по_странам", [
                columns.map((c) => c.label),
                ...table.sorted.map((t) => columns.map((c) => c.value(t))),
              ])}
            >
              CSV
            </ActionButton>
            <ExcelButton
              disabled={!list.length}
              onClick={() => file.excel("ТМ_по_странам", [listSheet(
                "ТМ",
                columns.map((c) => c.label),
                table.sorted.map((t) => columns.map((c) => c.value(t))),
                columns.map((c) => (c.num ? 11 : c.wrap ? 30 : 16)),
                columns.flatMap((c, i) => (c.wrap ? [i] : [])),
              )], list.length)}
            />
          </div>
        )}
      >
        <DataTable
          table={table}
          rowKey={(t) => t.key}
          onRow={(t) => openList(
            `ТМ ${t.name}`, all.filter((x) => x.tmKey === t.key),
          )}
        />
      </SectionCard>
      <Matrix list={list} target={target} />
    </Page>
  );
}

function Busy({ tm, target }: { tm: Trademark; target: string }) {
  if (!tm.busy) {
    return (
      <span className="rounded-full bg-pos-tint px-2 py-0.5 text-xs font-semibold text-pos">
        свободна
      </span>
    );
  }
  const other = tm.busy.gens.some((g) => !tm.gens.includes(g));
  return (
    <span
      className="flex flex-col items-start gap-0.5"
      data-tip={`В ${target} эта ТМ уже используется: ${tm.busy.gens.join("; ")}`}
    >
      <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad-ink">
        занята, {tm.busy.offer.raw}
      </span>
      {other && <span className="text-xs text-warn-ink">другой МНН</span>}
    </span>
  );
}

function Matrix({
  list, target,
}: {
  list: Trademark[];
  target: string | undefined;
}) {
  const { openCard } = useVpc2();
  const top = [...list]
    .sort((a, b) => b.registered - a.registered || b.best.size - a.best.size)
    .slice(0, MATRIX);
  const countries = uniq([
    ...(target ? [target] : []),
    ...uniq(top.flatMap((t) => [...t.best.keys()])).sort(),
  ]);
  if (!top.length) return null;
  return (
    <SectionCard
      title="Матрица: марка × страна"
      note={`В ячейке статус и ДРУ. Первые ${Math.min(MATRIX, top.length)} марок по числу стран с РУ.`}
    >
      <div className="max-h-[640px] overflow-auto rounded-inner border border-line-strong">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-[3] border-b border-r border-line-strong bg-sidebar px-3 py-2.5 text-left font-medium text-muted">
                ТМ
              </th>
              {countries.map((c) => (
                <th
                  key={c}
                  className={clsx(
                    "sticky top-0 z-[2] border-b border-line-strong px-2 py-2.5 font-semibold",
                    c === target ? "bg-accent-tint text-accent" : "bg-sidebar",
                  )}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {top.map((t) => (
              <tr key={t.key}>
                <td
                  title={t.gens.join("; ")}
                  className="sticky left-0 z-[1] max-w-[240px] truncate border-b border-r border-line bg-white px-3 py-1.5"
                >
                  <b className="font-semibold">{t.name}</b>{" "}
                  <span className="text-faint">{t.gens[0]}</span>
                </td>
                {countries.map((c) => {
                  const x = t.best.get(c);
                  return (
                    <td
                      key={c}
                      className={clsx(
                        "border-b border-line px-1.5 py-1 text-center",
                        c === target && "bg-accent-tint/50",
                      )}
                    >
                      {x && (
                        <button
                          type="button"
                          onClick={() => openCard(x)}
                          data-tip={`${t.name}, ${c}\n${x.raw}, ДРУ ${x.dru}`}
                          className="tr-soft inline-flex flex-col items-center rounded-md border-0 bg-transparent px-1.5 py-0.5 hover:bg-subtle"
                        >
                          <span className="flex items-center gap-1 font-semibold">
                            <span
                              className="size-1.5 rounded-full"
                              style={{ background: STATE_COLORS[x.state] }}
                            />
                            {x.raw}
                          </span>
                          <span className="text-[10px] text-faint">{x.dru}</span>
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
