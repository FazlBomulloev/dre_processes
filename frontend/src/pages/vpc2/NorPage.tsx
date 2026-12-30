import {
  type CSSProperties, type ReactNode, useDeferredValue, useMemo, useState,
} from "react";
import { ClipboardList, FileText, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { SectionCard, Seg } from "../../components/vpc/insight";
import { Pager } from "../../components/vpc2/DataTable";
import { NorColumnMenu } from "../../components/vpc2/NorColumnMenu";
import {
  ActionButton, Chip, ExcelButton, Picker, SearchBox, Subtitle, Toolbar,
} from "../../components/vpc2/controls";
import { TextPanel } from "../../components/vpc2/panels";
import { useStored } from "../../hooks/useStored";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import { formatInt } from "../../lib/format";
import { STATE_COLORS } from "../../lib/vpc";
import {
  fmtDay, isoDay, parseDay, todayDay,
} from "../../lib/vpc2/dates";
import { optionsOf } from "../../lib/vpc2/filters";
import { statusText } from "../../lib/vpc2/model";
import {
  type NorField, type NorQuery, type Plan, type Product, columnKey, druOf,
  norCsv, norSheet, norView, plannable, planSheet, planText, planned,
  statusOptions, tmOf,
} from "../../lib/vpc2/nor";
import type { Offer } from "../../lib/vpc2/types";
import { counted } from "../../lib/vpc2/util";

const PLAN_KEY = "vpc2_plan_v1";
const SIZE = 150;

const CATEGORIES = [
  { value: "НПП", label: "НПП, партнёры" },
  { value: "НПП,НПП-", label: "НПП и НПП-" },
];
const PRODUCTS = [
  { value: "kk", label: "С контрактом хотя бы в 1 стране" },
  { value: "ru", label: "С РУ хотя бы в 1 стране" },
];
const VIEWS = [
  { value: "full", label: "Статус, ДРУ, ТМ" },
  { value: "short", label: "Только статус" },
] as const;

const FIXED = [
  { label: "МНН", width: 200, of: (p: Product) => p.gen },
  { label: "Форма", width: 88, of: (p: Product) => p.form },
  { label: "Доза", width: 108, of: (p: Product) => p.dose },
  { label: "Уп.", width: 56, of: (p: Product) => p.pack },
  { label: "Завод", width: 156, of: (p: Product) => p.maker },
].map((c, i, all) => ({
  ...c, left: all.slice(0, i).reduce((sum, x) => sum + x.width, 0),
}));

const fixedStyle = (c: (typeof FIXED)[number]): CSSProperties => ({
  left: c.left, minWidth: c.width, maxWidth: c.width,
});

interface Menu {
  country: string;
  field: NorField;
  anchor: HTMLElement;
}

export default function NorPage() {
  const {
    model, market, openCard, openList, openPanel, notify,
  } = useVpc2();
  const file = useExport();
  const initial: NorQuery = {
    gen: "", tm: "", makers: [], group: [], makerCountries: [],
    category: ["НПП"], products: ["kk"], inCountry: [], countries: [],
    view: "full", target: market ? [market] : [], plan: [], columns: {},
    sort: null,
  };
  const [query, setQuery] = useKept<NorQuery>("nor", initial);
  const [collapsed, setCollapsed] = useKept<string[]>("nor-collapsed", []);
  const [plan, setPlan] = useStored<Plan>(PLAN_KEY, {});
  const [position, setPosition] = useState<{ q: NorQuery; page: number }>(
    { q: query, page: 0 },
  );
  const [menu, setMenu] = useState<Menu | null>(null);
  const [clearing, setClearing] = useState(false);
  const lazy = useDeferredValue(query);
  const all = model.offers;
  const change = (patch: Partial<NorQuery>) =>
    setQuery({ ...query, ...patch });

  const view = useMemo(() => norView(all, lazy, plan), [all, lazy, plan]);
  const { list, countries, total, registered } = view;
  const target = query.target[0];
  const marks = target ? plan[target] ?? {} : {};
  const planCount = Object.keys(marks).length;
  const full = query.view === "full";
  const isShort = (c: string) => !full || collapsed.includes(c);

  const pages = Math.max(1, Math.ceil(list.length / SIZE));
  const page = position.q === query ? Math.min(position.page, pages - 1) : 0;
  const visible = list.slice(page * SIZE, (page + 1) * SIZE);

  const setMark = (key: string, on: boolean) => {
    const next = { ...marks };
    if (on) next[key] = isoDay(todayDay());
    else delete next[key];
    setPlan({ ...plan, [target]: next });
  };
  const toggleCountry = (c: string) => setCollapsed(
    collapsed.includes(c)
      ? collapsed.filter((x) => x !== c) : [...collapsed, c],
  );
  const withPlan = (run: (rows: Product[]) => void) => {
    const rows = planned(all, plan, target);
    if (rows.length) run(rows);
    else notify(`План для ${target} пуст. Отметьте продукты галочками`);
  };

  const filterTexts = [
    query.gen && `МНН: ${query.gen}`,
    query.makers.length && `Завод: ${query.makers.join(", ")}`,
    query.tm && `ТМ: ${query.tm}`,
    query.group[0] && `Группа формы: ${query.group[0]}`,
    query.makerCountries.length
      && `Страна завода: ${query.makerCountries.join(", ")}`,
    query.category[0] && `Категория: ${query.category[0]}`,
    query.products[0]
      && PRODUCTS.find((p) => p.value === query.products[0])?.label,
    query.inCountry[0] && `Есть в стране: ${query.inCountry[0]}`,
  ].filter(Boolean) as string[];

  const chips = Object.entries(query.columns).map(([key, f]) => {
    const [country, field] = key.split("|");
    const text = field === "status"
      ? `статус: ${f.statuses!.slice(0, 4).join(", ") || "ничего"}`
        + (f.statuses!.length > 4 ? "…" : "")
      : [
        "ТМ", f.text && `«${f.text}»`,
        f.mode === "filled" && "заполнена", f.mode === "empty" && "пусто",
      ].filter(Boolean).join(" ");
    return { key, text: `${country}: ${text}` };
  });
  const setColumn = (key: string, value: NorQuery["columns"][string] | null) => {
    const next = { ...query.columns };
    if (value) next[key] = value;
    else delete next[key];
    change({ columns: next });
  };

  return (
    <Page maxWidth={1760}>
      <PageHeader title="NOR" subtitle={<Subtitle count={all.length} />} />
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
          placeholder="Торговая марка"
        />
        <Picker
          multi
          label="Завод"
          value={query.makers}
          options={() => optionsOf(all, (x) => x.maker)}
          onChange={(makers) => change({ makers })}
        />
        <Picker
          multi
          label="Страна завода"
          value={query.makerCountries}
          options={() => optionsOf(all, (x) => x.mcountry)}
          onChange={(makerCountries) => change({ makerCountries })}
        />
        <Picker
          label="Категория"
          value={query.category}
          options={CATEGORIES}
          onChange={(category) => change({ category })}
        />
        <Picker
          label="Продукты"
          value={query.products}
          options={PRODUCTS}
          onChange={(next) => change({ products: next })}
        />
        <Picker
          label="Группа форм"
          value={query.group}
          options={() => optionsOf(all, (x) => x.fg)}
          onChange={(group) => change({ group })}
        />
        <Picker
          label="Есть в стране"
          value={query.inCountry}
          options={() => optionsOf(all, (x) => x.country)}
          onChange={(inCountry) => change({ inCountry })}
        />
        <Picker
          multi
          label="Показать страны"
          value={query.countries}
          options={() => optionsOf(all, (x) => x.country)}
          onChange={(next) => change({ countries: next })}
        />
      </Toolbar>
      <SectionCard
        title="План запросов"
        note={target
          ? `Отмечайте галочками продукты в колонке ${target}. Отметки хранятся в этом браузере.`
          : "Выберите страну, для которой собираете список"}
        right={(
          <div className="flex flex-wrap items-center gap-2">
            {file.allowed && (
              <ExcelButton
                label="План в Excel"
                disabled={!planCount}
                onClick={() => withPlan((rows) => file.excel(
                  `план_${target}`, [planSheet(rows, plan, target)],
                  rows.length,
                ))}
              />
            )}
            <ActionButton
              disabled={!planCount}
              icon={<FileText size={14} />}
              onClick={() => withPlan((rows) => openPanel({
                title: `Текст для аналитиков, план ${target}`,
                width: 720,
                body: (
                  <TextPanel
                    note={`${rows.length} поз., сгруппировано по заводам. Можно отредактировать.`}
                    text={planText(rows, target)}
                  />
                ),
              }))}
            >
              Текст для аналитиков
            </ActionButton>
            {clearing ? (
              <>
                <ActionButton
                  icon={<Trash2 size={14} />}
                  onClick={() => {
                    setPlan({ ...plan, [target]: {} });
                    setClearing(false);
                  }}
                >
                  Снять {planCount} отметок
                </ActionButton>
                <ActionButton onClick={() => setClearing(false)}>
                  Оставить
                </ActionButton>
              </>
            ) : (
              <ActionButton
                disabled={!planCount}
                onClick={() => setClearing(true)}
              >
                Очистить план
              </ActionButton>
            )}
          </div>
        )}
      >
        <div className="relative z-10 flex flex-wrap items-center gap-2">
          <Picker
            label="План для"
            value={query.target}
            options={() => optionsOf(all, (x) => x.country)}
            onChange={(next) => change({
              target: next, plan: next.length ? query.plan : [],
            })}
          />
          {target && (
            <Picker
              label="Показать"
              value={query.plan}
              options={[
                {
                  value: "strong",
                  label: "Кандидаты: в других странах есть Кк и выше",
                },
                {
                  value: "any",
                  label: "Кандидаты: в других странах есть любой статус",
                },
                { value: "plan", label: "Только отмеченные в план" },
              ]}
              onChange={(next) => change({ plan: next })}
            />
          )}
          {target && (
            <span className="flex items-center gap-1.5 text-[13px] text-muted-2">
              <ClipboardList size={14} />
              В плане {target}: <b className="text-fg">{formatInt(planCount)}</b>
            </span>
          )}
        </div>
      </SectionCard>
      <SectionCard
        title={[
          counted(list.length, "продукт", "продукта", "продуктов"),
          counted(countries.length, "страна", "страны", "стран"),
        ].join(", ")}
        note="В шапке страны: сколько с РУ и сколько всего"
        right={(
          <div className="flex flex-wrap items-center gap-2">
            <Seg
              label="Вид"
              options={VIEWS}
              value={query.view}
              onChange={(next) => change({ view: next })}
            />
            {full && (
              <ActionButton
                onClick={() => setCollapsed(collapsed.length ? [] : countries)}
              >
                {collapsed.length ? "Развернуть все" : "Свернуть все"}
              </ActionButton>
            )}
            {file.allowed && (
              <>
                <ActionButton onClick={() => file.csv("NOR", norCsv(view))}>
                  CSV
                </ActionButton>
                <ExcelButton
                  disabled={!list.length}
                  tip="Таблица как на экране: те же страны, фильтры и цвета. Все строки, не только эта страница."
                  onClick={() => file.excel("NOR", [norSheet(
                    view, isShort, model.built, filterTexts,
                  )], list.length)}
                />
              </>
            )}
          </div>
        )}
      >
        {(chips.length > 0 || query.sort) && (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((c) => (
              <Chip key={c.key} onRemove={() => setColumn(c.key, null)}>
                {c.text}
              </Chip>
            ))}
            {query.sort && (
              <Chip onRemove={() => change({ sort: null })}>
                Сортировка: {query.sort.country},{" "}
                {query.sort.field === "status" ? "статус" : "ТМ"}{" "}
                {query.sort.dir > 0 ? "↑" : "↓"}
              </Chip>
            )}
          </div>
        )}
        <div className="max-h-[calc(var(--screen-h)-180px)] overflow-auto rounded-inner border border-line-strong">
          <table className="border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                {FIXED.map((c, i) => (
                  <th
                    key={c.label}
                    rowSpan={2}
                    style={fixedStyle(c)}
                    className={clsx(
                      "sticky top-0 z-[4] border-b border-line-strong bg-sidebar px-2.5 text-left font-medium text-muted",
                      i === FIXED.length - 1 && "border-r",
                    )}
                  >
                    {c.label}
                  </th>
                ))}
                {countries.map((c) => (
                  <th
                    key={c}
                    colSpan={isShort(c) ? 1 : 3}
                    className={clsx(
                      "sticky top-0 z-[3] h-9 border-b border-l border-line-strong px-2 text-left font-semibold",
                      c === target ? "bg-accent-tint text-accent" : "bg-sidebar",
                    )}
                  >
                    <button
                      type="button"
                      disabled={!full}
                      aria-expanded={!isShort(c)}
                      data-tip={`${c}: с РУ ${registered.get(c) ?? 0} из ${total.get(c) ?? 0} продуктов${full ? "\nНажмите, чтобы свернуть или развернуть" : ""}`}
                      onClick={() => toggleCountry(c)}
                      className="flex items-center gap-1.5 whitespace-nowrap border-0 bg-transparent p-0 text-[13px] text-inherit disabled:cursor-default"
                    >
                      {full && (
                        <span className="text-faint">
                          {isShort(c) ? "+" : "−"}
                        </span>
                      )}
                      {c}
                      <span className="text-[11px] font-normal text-faint">
                        {registered.get(c) ?? 0}/{total.get(c) ?? 0}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
              <tr>
                {countries.flatMap((c) => {
                  const head = (field: NorField, label: string) => {
                    const sorted = query.sort?.country === c
                      && query.sort.field === field;
                    const active = sorted
                      || Boolean(query.columns[columnKey(c, field)]);
                    return (
                      <SubHead
                        key={`${c}:${field}`}
                        first={field === "status"}
                        tinted={c === target}
                      >
                        <button
                          type="button"
                          aria-label={`${c}: сортировка и фильтр, ${label}`}
                          onClick={(e) => setMenu({
                            country: c, field, anchor: e.currentTarget,
                          })}
                          className={clsx(
                            "border-0 bg-transparent p-0 text-[11px] hover:text-fg",
                            active ? "font-semibold text-accent" : "text-muted",
                          )}
                        >
                          {label}
                          {sorted ? (query.sort!.dir > 0 ? " ↑" : " ↓") : " ▾"}
                        </button>
                      </SubHead>
                    );
                  };
                  if (isShort(c)) return [head("status", "статус")];
                  return [
                    head("status", "статус"),
                    <SubHead key={`${c}:dru`} tinted={c === target}>
                      <span className="text-[11px] text-muted">ДРУ</span>
                    </SubHead>,
                    head("tm", "ТМ"),
                  ];
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.key} className="group">
                  {FIXED.map((c, i) => (
                    <td
                      key={c.label}
                      title={c.of(p)}
                      style={fixedStyle(c)}
                      onClick={() => openList(
                        `${p.gen}, ${p.form} ${p.dose}, ${p.maker}`, p.rows,
                      )}
                      className={clsx(
                        "sticky z-[1] cursor-pointer truncate border-b border-line bg-white px-2.5 py-1.5 group-hover:bg-subtle",
                        i === 0 && "font-semibold",
                        i === FIXED.length - 1 && "border-r border-r-line-strong",
                      )}
                    >
                      {c.of(p)}
                    </td>
                  ))}
                  {countries.map((c) => (
                    <CountryCells
                      key={c}
                      offer={p.best.get(c)}
                      short={isShort(c)}
                      target={c === target}
                      planned={marks[p.key]}
                      country={c}
                      onOpen={openCard}
                      onPlan={(on) => setMark(p.key, on)}
                    />
                  ))}
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td
                    colSpan={FIXED.length + countries.length * 3}
                    className="px-4 py-10 text-sm text-faint"
                  >
                    Ничего не найдено
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager
          page={page}
          pages={pages}
          total={list.length}
          onPage={(next) => setPosition({ q: query, page: next })}
        />
      </SectionCard>
      {menu && (
        <NorColumnMenu
          key={columnKey(menu.country, menu.field)}
          country={menu.country}
          field={menu.field}
          anchor={menu.anchor}
          options={menu.field === "status" ? statusOptions(
            norView(
              all, query, plan, columnKey(menu.country, menu.field),
            ).list, menu.country,
          ) : []}
          filter={query.columns[columnKey(menu.country, menu.field)]}
          sort={query.sort}
          onSort={(dir) => {
            change({
              sort: dir
                ? { country: menu.country, field: menu.field, dir } : null,
            });
            setMenu(null);
          }}
          onFilter={(value) =>
            setColumn(columnKey(menu.country, menu.field), value)}
          onClose={() => setMenu(null)}
        />
      )}
    </Page>
  );
}

function SubHead({
  children, first = false, tinted,
}: {
  children: ReactNode;
  first?: boolean;
  tinted: boolean;
}) {
  return (
    <th
      className={clsx(
        "sticky top-9 z-[3] h-7 whitespace-nowrap border-b border-line-strong px-2 text-left font-medium",
        first && "border-l", tinted ? "bg-accent-tint" : "bg-sidebar",
      )}
    >
      {children}
    </th>
  );
}

function CountryCells({
  offer, short, target, planned: since, country, onOpen, onPlan,
}: {
  offer: Offer | undefined;
  short: boolean;
  target: boolean;
  planned: string | undefined;
  country: string;
  onOpen: (offer: Offer) => void;
  onPlan: (on: boolean) => void;
}) {
  const cell = clsx(
    "border-b border-line px-2 py-1.5",
    target ? "bg-accent-tint/50" : "group-hover:bg-subtle",
  );
  const open = offer && (() => onOpen(offer));
  const tip = offer && [
    `${country}, ${offer.raw}: ${statusText(offer)}`,
    `ДРУ: ${offer.dru}`,
    `ТМ: ${[offer.tmEn, offer.tmRu].filter(Boolean).join(" / ") || "—"}`,
    offer.sd != null && `Дата статуса: ${fmtDay(offer.sd)}`,
  ].filter(Boolean).join("\n");
  return (
    <>
      <td
        data-tip={tip}
        onClick={open}
        className={clsx(
          cell, "min-w-[68px] whitespace-nowrap border-l border-l-line-strong",
          offer && "cursor-pointer font-semibold",
        )}
      >
        <span className="flex items-center gap-1.5">
          {offer && (
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ background: STATE_COLORS[offer.state] }}
            />
          )}
          {offer?.raw}
          {target && plannable(offer) && (
            <input
              type="checkbox"
              aria-label={`В план для ${country}`}
              checked={Boolean(since)}
              data-tip={since
                ? `В плане с ${fmtDay(parseDay(since))}`
                : `Отметить в план для ${country}`}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onPlan(e.target.checked)}
              className="ml-auto size-4 accent-fg"
            />
          )}
        </span>
      </td>
      {!short && (
        <>
          <td
            onClick={open}
            className={clsx(cell, "whitespace-nowrap", offer && "cursor-pointer")}
          >
            {druOf(offer)}
          </td>
          <td
            onClick={open}
            title={tmOf(offer)}
            className={clsx(
              cell, "max-w-[150px] truncate", offer && "cursor-pointer",
            )}
          >
            {tmOf(offer)}
          </td>
        </>
      )}
    </>
  );
}
