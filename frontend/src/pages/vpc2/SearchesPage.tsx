import { useDeferredValue, useMemo, useState } from "react";
import clsx from "clsx";
import { ImageIcon } from "lucide-react";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { EmptyCard } from "../../components/ui/states";
import { SectionCard } from "../../components/vpc/insight";
import { Bars } from "../../components/vpc2/Bars";
import { CountryCode } from "../../components/vpc/chips";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  BucketTag, RepeatDetails, TopReport,
} from "../../components/vpc2/SearchParts";
import {
  ActionButton, Chip, ExcelButton, Picker, SearchBox, Toolbar,
} from "../../components/vpc2/controls";
import { OfferChip } from "../../components/vpc2/tags";
import { useStored } from "../../hooks/useStored";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import {
  fmtDay, isoDay, todayDay,
} from "../../lib/vpc2/dates";
import {
  BUCKETS, type Bucket, NOT_CANCELLED, type Repeat, type SearchQuery,
  type SearchRow, bucketOf, bucketRank, buildSearches, hereText,
  isElsewhere, repeats, repeatsSheet, searchFits, searchesSheet,
} from "../../lib/vpc2/searches";
import {
  countBy, heatShade, jumpTo, keyText, num, pct, ranked,
} from "../../lib/vpc2/util";

const TOP_KEY = "vpc2_top_searches_v1";
const LIST = "searches-list";
const CHIPS = 4;
const AGES: [string, number, number][] = [
  ["до 3 месяцев", 0, 90],
  ["3–6 месяцев", 91, 182],
  ["6–12 месяцев", 183, 365],
  ["1–2 года", 366, 730],
  ["больше 2 лет", 731, Infinity],
];
const REPEAT_MODES = [
  { value: "2", label: "В 2 и более странах" },
  { value: "3", label: "В 3 и более странах" },
  { value: "1", label: "Все, включая 1 страну" },
  { value: "top", label: "Только отмеченные ТОП" },
];

const count = (rows: SearchRow[], of: (x: SearchRow) => string) =>
  ranked(countBy(rows, of)).filter(([v]) => v !== "—")
    .map(([value, n]) => ({ value, count: n }));

export default function SearchesPage() {
  const { model, market, openList, openCard } = useVpc2();
  const file = useExport();
  const initial: SearchQuery = {
    gen: "", country: [], curator: [], priority: [], category: [],
    status: [NOT_CANCELLED], outcome: [],
  };
  const [query, setQuery] = useKept<SearchQuery>("searches", initial);
  const [cell, setCell] = useState<{ c: string; b: Bucket } | null>(null);
  const q = useDeferredValue(query);
  const change = (patch: Partial<SearchQuery>) => {
    setQuery({ ...query, ...patch });
    setCell(null);
  };

  const searches = useMemo(() => buildSearches(model), [model]);
  const source = useMemo(
    () => (market
      ? searches.rows.filter((x) => x.country === market) : searches.rows),
    [searches, market],
  );
  const rows = useMemo(
    () => source.filter((x) => searchFits(x, q, {})), [source, q],
  );
  const matrix = useMemo(
    () => source.filter((x) => searchFits(x, q, { outcome: true })),
    [source, q],
  );
  const shared = useMemo(
    () => searches.rows.filter((x) =>
      searchFits(x, q, { country: true, outcome: true })),
    [searches, q],
  );
  const list = useMemo(() => (cell
    ? matrix.filter((x) => x.country === cell.c && x.bucket === cell.b)
    : rows), [rows, matrix, cell]);

  const columns = useMemo<Column<SearchRow>[]>(() => [
    { id: "id", label: "ID", num: true, value: (x) => Number(x.id) || x.id },
    { id: "country", label: "Страна", value: (x) => x.country,
      cell: (x) => <CountryCode code={x.country} />, },
    { id: "gen", label: "МНН", wrap: 170, value: (x) => x.gen },
    {
      id: "form", label: "Форма", value: (x) => x.form,
      cell: (x) => (x.group == null ? x.form : (
        <span
          className="tip-u"
          data-tip={`Группа форм ${x.group}: ${(searches.groupForms.get(x.group) ?? []).join(", ")}\nВарианты ищутся по всей группе`}
        >
          {x.form}
        </span>
      )),
    },
    { id: "dose", label: "Доза", wrap: 90, value: (x) => x.dose },
    { id: "priority", label: "Приоритет", value: (x) => x.priority },
    {
      id: "age", label: "Дней", num: true, value: (x) => x.age,
      tip: "Дней с даты запроса",
    },
    { id: "status", label: "Статус КВПП", value: (x) => x.status },
    {
      id: "bucket", label: "Итог по ВПЦ",
      value: (x) => bucketOf(x.bucket).short,
      sort: (x) => bucketRank(x.bucket),
      cell: (x) => <BucketTag id={x.bucket} />,
      tip: "Самый дальний этап среди заводов по этому поиску в стране",
    },
    {
      id: "here", label: "Заводы в стране", wrap: 230, value: hereText,
      sort: (x) => x.hereMakers.length,
      cell: (x) => (x.hereMakers.length ? (
        <span className="flex flex-wrap items-center gap-1">
          {x.hereMakers.slice(0, CHIPS).map((y) => (
            <OfferChip
              key={y.id}
              offer={y}
              label={y.maker.slice(0, 18)
                + (keyText(y.form) === keyText(x.form) ? "" : `, ${y.form}`)}
              onOpen={openCard}
            />
          ))}
          {x.hereMakers.length > CHIPS && (
            <span className="text-xs text-faint">
              +{x.hereMakers.length - CHIPS}
            </span>
          )}
        </span>
      ) : null),
    },
    {
      id: "other", label: "В других странах", num: true,
      value: (x) => x.otherMakers.length,
      cell: (x) => (x.otherMakers.length ? (
        <span className="tip-u" data-tip={x.otherCountries.join(", ")}>
          {x.otherMakers.length} зав., {x.otherCountries.length} стр.
        </span>
      ) : <span className="text-faint">—</span>),
      tip: "Действующие варианты того же МНН и формы",
    },
    {
      id: "comment", label: "Комментарий", value: (x) => x.comment,
      cell: (x) => (x.comment || x.reason ? (
        <span
          className="tip-u"
          data-tip={[
            x.reason && `Причина остановки: ${x.reason}`, x.comment,
          ].filter(Boolean).join("\n")}
        >
          есть
        </span>
      ) : <span className="text-faint">—</span>),
    },
  ], [searches, openCard]);
  const table = useTable(list, columns, { id: "bucket", dir: 1 });

  if (!model.ref.kvpp) {
    return (
      <Page>
        <PageHeader title="Статус поисков" />
        <EmptyCard
          title="Данные КВПП недоступны"
          description="Справочник поисков не подключён или не виден с вашим доступом."
        />
      </Page>
    );
  }

  const buckets = countBy(rows, (x) => x.bucket);
  const outcome = (value: string) => ({
    active: query.outcome[0] === value,
    onClick: () => {
      change({ outcome: query.outcome[0] === value ? [] : [value] });
      jumpTo(LIST);
    },
  });
  const figure = (id: Bucket) => {
    const value = buckets.get(id) ?? 0;
    return {
      label: bucketOf(id).label, value, note: pct(value, rows.length),
      ...outcome(id),
    };
  };
  const waiting = rows.filter((x) => x.bucket !== "res" && x.age != null);

  return (
    <Page maxWidth={1440}>
      <PageHeader
        title="Статус поисков"
        subtitle={(
          <>
            {market ? `Рынок ${market}` : "Все рынки"},{" "}
            {num(source.length)} поисков КВПП, ВПЦ на {fmtDay(model.built)}
          </>
        )}
      />
      <Toolbar
        onReset={JSON.stringify(query) === JSON.stringify(initial)
          ? null : () => change(initial)}
      >
        <SearchBox
          value={query.gen}
          onChange={(gen) => change({ gen })}
          placeholder="МНН"
        />
        {!market && (
          <Picker
            multi
            label="Страна"
            value={query.country}
            options={() => count(source, (x) => x.country)}
            onChange={(country) => change({ country })}
          />
        )}
        <Picker
          multi
          label="Куратор"
          value={query.curator}
          options={() => count(source, (x) => x.curator)}
          onChange={(curator) => change({ curator })}
        />
        <Picker
          label="Приоритет"
          value={query.priority}
          options={() => count(source, (x) => x.priority)}
          onChange={(priority) => change({ priority })}
        />
        <Picker
          label="Категория"
          value={query.category}
          options={() => count(source, (x) => x.category)}
          onChange={(category) => change({ category })}
        />
        <Picker
          label="Статус КВПП"
          value={query.status}
          options={[
            { value: NOT_CANCELLED, label: "Все, кроме «Отменено»" },
            ...count(source, (x) => x.status),
          ]}
          onChange={(status) => change({ status })}
        />
        <Picker
          label="Итог"
          value={query.outcome}
          options={[
            ...BUCKETS.map((b) => ({ value: b.id, label: b.label })),
            { value: "nores", label: "Без результата" },
            {
              value: "elsewhere",
              label: "Нет в стране, но есть в других странах",
            },
          ]}
          onChange={(next) => change({ outcome: next })}
        />
      </Toolbar>
      <Kpis
        items={[
          {
            label: "Поисков", value: rows.length,
            tip: "Поиск КВПП сопоставлен с ВПЦ по МНН и группе лекарственной формы в той же стране.",
          },
          { ...figure("none"), tone: buckets.get("none") ? "bad" : undefined },
          {
            label: "Нет в стране, но есть в других",
            value: rows.filter(isElsewhere).length,
            note: "можно предложить те же заводы",
            ...outcome("elsewhere"),
          },
          { ...figure("res"), tone: "good" },
        ]}
      />
      <Kpis
        look="card"
        items={(["stop", "vb", "neg", "kk"] as const).map(figure)}
      />
      <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5 max-lg:grid-cols-1">
        <SectionCard
          title="По странам и итогу"
        >
          <Matrix
            rows={matrix}
            onPick={(c, b) => {
              setCell({ c, b });
              jumpTo(LIST);
            }}
          />
        </SectionCard>
        <SectionCard
          title="Как долго ищем"
          note="Поиски без РУ и заявки, по дате запроса"
        >
          <Bars
            items={AGES.map(([label, from, to]) => {
              const value = waiting.filter((x) =>
                x.age! >= from && x.age! <= to).length;
              return {
                id: label, label, value, note: pct(value, waiting.length),
                color: from > 365 ? "var(--color-cat-stop)" : undefined,
              };
            })}
          />
        </SectionCard>
      </div>
      <div id={LIST} className="scroll-mt-4">
        <SectionCard
          title="Поиски"
          note={`${num(list.length)} поисков. В строке открываются все позиции ВПЦ по этому МНН и форме`}
          right={file.allowed && (
            <ExcelButton
              disabled={!list.length}
              onClick={() => file.excel(
                "поиски", [searchesSheet(table.sorted)], list.length,
              )}
            />
          )}
        >
          {cell && (
            <div className="flex">
              <Chip onRemove={() => setCell(null)}>
                {cell.c}, {bucketOf(cell.b).short}
              </Chip>
            </div>
          )}
          <DataTable
            table={table}
            rowKey={(x) => x.index}
            onRow={(x) => openList(
              `Поиск ${x.id}: ${x.gen} ${x.form}`, [...x.here, ...x.other],
              { target: x.country },
            )}
          />
        </SectionCard>
      </div>
      {(!market || searches.rows.length > source.length) && (
        <Repeats
          rows={repeats(shared, searches)}
          market={market}
          total={shared.length}
        />
      )}
    </Page>
  );
}

function Matrix({
  rows, onPick,
}: {
  rows: SearchRow[];
  onPick: (country: string, bucket: Bucket) => void;
}) {
  const countries = ranked(countBy(rows, (x) => x.country));
  const cells = countBy(rows, (x) => `${x.country}|${x.bucket}`);
  const top = Math.max(1, ...cells.values());
  return (
    <div className="max-h-[460px] overflow-auto">
      <table className="w-full border-separate border-spacing-1 text-sm">
        <thead>
          <tr className="text-xs text-muted-2">
            <th className="text-left font-medium">Страна</th>
            {BUCKETS.map((b) => (
              <th key={b.id} className="px-1 pb-1 font-medium">{b.short}</th>
            ))}
            <th className="px-1 font-medium">Всего</th>
            <th className="px-1 font-medium">% РУ</th>
          </tr>
        </thead>
        <tbody>
          {countries.map(([c, total]) => (
            <tr key={c}>
              <th scope="row" className="pr-2 text-left">
                <CountryCode code={c} />
              </th>
              {BUCKETS.map((b) => {
                const value = cells.get(`${c}|${b.id}`) ?? 0;
                return (
                  <td key={b.id} className="p-0 text-center">
                    {value ? (
                      <button
                        type="button"
                        aria-label={`${c}, ${b.short}: ${value}`}
                        onClick={() => onPick(c, b.id)}
                        className={clsx(
                          "tr-soft h-[38px] w-full rounded-lg border-0 font-mono text-[13px] hover:brightness-95",
                          value / top > 0.45 ? "text-white" : "text-fg",
                        )}
                        style={{ background: heatShade(value, top) }}
                      >
                        {num(value)}
                      </button>
                    ) : (
                      <span className="flex h-[38px] items-center justify-center rounded-lg bg-subtle text-xs text-faintest">
                        —
                      </span>
                    )}
                  </td>
                );
              })}
              <td className="text-center font-semibold tabular-nums">
                {num(total)}
              </td>
              <td className="text-center tabular-nums text-muted">
                {pct(cells.get(`${c}|res`) ?? 0, total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Repeats({
  rows, market, total,
}: {
  rows: Repeat[];
  market: string | null;
  total: number;
}) {
  const { openPanel, notify } = useVpc2();
  const file = useExport();
  const [mode, setMode] = useKept("repeat-mode", ["2"]);
  const [top, setTop] = useStored<Record<string, string>>(TOP_KEY, {});
  const [clearing, setClearing] = useState(false);
  const all = useMemo(() => (market
    ? rows.filter((g) => g.best.some((x) => x.country === market))
    : rows), [rows, market]);
  const list = useMemo(() => all.filter((g) => (mode[0] === "top"
    ? top[g.key] : g.best.length >= Number(mode[0]))), [all, mode, top]);
  const marked = all.filter((g) => top[g.key]);
  const several = all.filter((g) => g.best.length >= 2);
  const inSeveral = several.reduce((n, g) => n + g.items.length, 0);

  const columns = useMemo<Column<Repeat>[]>(() => [
    { id: "gen", label: "МНН", wrap: 160, value: (g) => g.gen },
    {
      id: "forms", label: "Формы", wrap: 110, value: (g) => g.forms.join(", "),
    },
    { id: "count", label: "Стран", num: true, value: (g) => g.best.length },
    {
      id: "countries", label: "Страны и итог", wrap: 220,
      value: (g) => g.best
        .map((x) => `${x.country}: ${bucketOf(x.bucket).short}`).join("; "),
      sort: (g) => g.open,
      cell: (g) => (
        <span className="flex flex-wrap gap-1">
          {g.best.map((x) => (
            <BucketTag
              key={x.index}
              id={x.bucket}
              label={x.country}
              tip={[
                `${x.country}, поиск ${x.id}, ${x.form} ${x.dose}`,
                `Куратор: ${x.curator}${x.age == null ? "" : `, ${x.age} дн. в поиске`}`,
                `Статус КВПП: ${x.status}`,
                `Итог по ВПЦ: ${bucketOf(x.bucket).label}`,
              ].join("\n")}
            />
          ))}
        </span>
      ),
    },
    {
      id: "open", label: "Без вариантов", num: true, value: (g) => g.open,
      tip: "Стран, где вариантов нет или все остановлены",
    },
    {
      id: "forecast", label: "Прогноз, уп./год", num: true,
      value: (g) => g.forecast || null,
    },
    {
      id: "age", label: "Ищем, дн.", num: true, value: (g) => g.age || null,
      tip: "Самый долгий поиск в группе",
    },
    {
      id: "curators", label: "Кураторы", wrap: 130,
      value: (g) => g.curators.join(", "),
    },
    {
      id: "advice", label: "Что делать", wrap: 260, value: (g) => g.advice,
      cell: (g) => (
        <span
          className={g.tone === "good" ? "text-pos"
            : g.tone === "bad" ? "text-bad-ink" : undefined}
        >
          {g.advice}
        </span>
      ),
    },
  ], []);
  const table = useTable(list, columns, { id: "count", dir: -1 });

  return (
    <SectionCard
      title="Один продукт ищут несколько стран"
      note="МНН и группа формы, без учёта дозы"
      right={(
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          <Picker
            label="Показать"
            clearable={false}
            value={mode}
            options={REPEAT_MODES}
            onChange={setMode}
          />
          <ActionButton
            icon={<ImageIcon size={14} />}
            tip="Картинка по отмеченным ТОП-поискам для Telegram"
            onClick={() => {
              if (!marked.length) {
                notify("Отметьте галочкой ТОП нужные поиски");
                return;
              }
              openPanel({
                title: "Отчёт по приоритетным поискам", width: 1100,
                body: <TopReport rows={marked} />,
              });
            }}
          >
            Отчёт-картинка
          </ActionButton>
          {file.allowed && (
            <ExcelButton
              disabled={!list.length}
              onClick={() => file.excel(
                "повторы_поисков", [repeatsSheet(table.sorted)], list.length,
              )}
            />
          )}
        </div>
      )}
    >
      <div className="grid grid-cols-4 gap-x-6 gap-y-3 max-md:grid-cols-2">
        {[
          [several.length, `ищут 2+ страны, из ${num(all.length)}`],
          [inSeveral, `поисков в повторах, ${pct(inSeveral, total)} всех`],
          [
            several.filter((g) => !g.sources.length).length,
            "повторов без источника в ВПЦ",
          ],
          [
            several.filter((g) => g.open && g.ready).length,
            "есть готовый источник для других стран",
          ],
        ].map(([value, label]) => (
          <span key={label} className="flex flex-col">
            <b className="text-xl font-semibold tabular-nums">
              {num(value as number)}
            </b>
            <span className="text-xs text-muted-2">{label}</span>
          </span>
        ))}
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-3 text-[13px] text-muted-2">
        <span>
          Отмечено ТОП: <b className="text-fg">{marked.length}</b>, отметки
          хранятся в этом браузере
        </span>
        {marked.length > 0 && (clearing ? (
          <>
            <ActionButton
              onClick={() => {
                setTop({});
                setClearing(false);
              }}
            >
              Снять все отметки
            </ActionButton>
            <ActionButton onClick={() => setClearing(false)}>
              Оставить
            </ActionButton>
          </>
        ) : (
          <ActionButton onClick={() => setClearing(true)}>
            Снять отметки
          </ActionButton>
        ))}
      </div>
      <DataTable
        table={table}
        rowKey={(g) => g.key}
        selected={(g) => Boolean(top[g.key])}
        onRow={(g) => openPanel({
          title: `${g.gen}, ${g.forms.join(", ")}`,
          eyebrow: `Ищут стран: ${g.best.length}`,
          width: 1100,
          body: <RepeatDetails repeat={g} />,
        })}
        leadHead={<span className="text-xs font-medium text-muted">ТОП</span>}
        lead={(g) => (
          <input
            type="checkbox"
            aria-label={`ТОП: ${g.gen}`}
            className="size-4 accent-fg"
            checked={Boolean(top[g.key])}
            onChange={(e) => {
              const next = { ...top };
              if (e.target.checked) next[g.key] = isoDay(todayDay());
              else delete next[g.key];
              setTop(next);
            }}
          />
        )}
      />
    </SectionCard>
  );
}
