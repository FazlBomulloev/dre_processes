import { useDeferredValue, useMemo } from "react";
import clsx from "clsx";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { EmptyCard } from "../../components/ui/states";
import { SectionCard } from "../../components/vpc/insight";
import { CountryCode } from "../../components/vpc/chips";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  ExcelButton, Picker, SearchBox, Subtitle, Toolbar,
} from "../../components/vpc2/controls";
import { CategoryTag, OfferChip } from "../../components/vpc2/tags";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import { fmtDay } from "../../lib/vpc2/dates";
import { optionsOf } from "../../lib/vpc2/filters";
import {
  type ForecastCountry, type ForecastProduct, forecastCountries,
  forecastProducts, forecastSheet,
} from "../../lib/vpc2/forecast";
import { num, sum, uniq } from "../../lib/vpc2/util";

const MIX = [
  { value: "mono", label: "Только монопрепарат" },
  { value: "combo", label: "Только комбинации" },
];

interface Query {
  gen: string;
  maker: string[];
  mix: string[];
  group: string[];
  form: string[];
  dose: string[];
  country: string[];
  all: string[];
}

export default function ForecastPage() {
  const { model, market, offers } = useVpc2();
  const initial: Query = {
    gen: "", maker: [], mix: [], group: [], form: [], dose: [], country: [],
    all: [],
  };
  const [query, setQuery] = useKept<Query>("forecast", initial);
  const q = useDeferredValue(query);
  const change = (patch: Partial<Query>) => setQuery({ ...query, ...patch });
  const source = market ? offers : model.offers;
  const gen = q.gen.trim().toUpperCase();
  const country = market ?? q.country[0];
  const ready = gen.length >= 3 || q.maker.length > 0 || Boolean(country);

  const base = useMemo(() => {
    const makers = new Set(q.maker);
    return source.filter((x) => (!gen || x.genU.includes(gen))
      && (!makers.size || makers.has(x.maker))
      && (!q.mix[0] || x.combo === (q.mix[0] === "combo"))
      && (!q.group[0] || x.fg === q.group[0]));
  }, [source, gen, q]);
  const products = useMemo(() => {
    if (!ready) return [];
    const list = forecastProducts(base.filter((x) =>
      (!q.form[0] || x.form === q.form[0])
      && (!q.dose[0] || x.dose === q.dose[0])
      && (!country || x.country === country)));
    return q.all.length ? list : list.filter((p) => p.forecast.size);
  }, [base, q, country, ready]);
  const countries = useMemo(() => forecastCountries(products), [products]);
  const totals = [0, 1, 2].map((k) => sum(countries.map((c) => c.years[k])));

  return (
    <Page maxWidth={1440}>
      <PageHeader
        title="Прогноз"
        subtitle={<Subtitle count={source.length} />}
      />
      <Toolbar
        onReset={JSON.stringify(query) === JSON.stringify(initial)
          ? null : () => setQuery(initial)}
      >
        <SearchBox
          value={query.gen}
          onChange={(value) => change({ gen: value })}
          placeholder="МНН, от 3 букв"
        />
        <Picker
          multi
          label="Завод"
          value={query.maker}
          options={() => optionsOf(source, (x) => x.maker)}
          onChange={(maker) => change({ maker })}
        />
        {!market && (
          <Picker
            label="Страна"
            value={query.country}
            options={() => optionsOf(source, (x) => x.country)}
            onChange={(next) => change({ country: next })}
          />
        )}
        <Picker
          label="Состав"
          value={query.mix}
          options={MIX}
          onChange={(mix) => change({ mix })}
        />
        <Picker
          label="Группа форм"
          value={query.group}
          options={() => optionsOf(source, (x) => x.fg)}
          onChange={(group) => change({ group, form: [], dose: [] })}
        />
        <Picker
          label="Форма"
          value={query.form}
          options={() => optionsOf(base, (x) => x.form)}
          onChange={(form) => change({ form, dose: [] })}
        />
        <Picker
          label="Доза"
          value={query.dose}
          options={() => optionsOf(
            base.filter((x) => !q.form[0] || x.form === q.form[0]),
            (x) => x.dose,
          )}
          onChange={(dose) => change({ dose })}
        />
        <Picker
          label="Показать"
          value={query.all}
          options={[{ value: "all", label: "И позиции без прогноза" }]}
          onChange={(next) => change({ all: next })}
        />
      </Toolbar>
      {!ready ? (
        <EmptyCard
          title="Введите МНН, выберите страну или завод"
          description="Покажем прогнозы в упаковках, которые отправляли заводам: по продуктам и по странам."
        />
      ) : (
        <>
          <Kpis
            cols={6}
            items={[
              {
                label: q.all.length ? "Продуктов" : "Продуктов с прогнозом",
                value: products.length,
              },
              {
                label: "Заводов",
                value: uniq(products.map((p) => p.offer.maker)).length,
              },
              { label: "Стран с прогнозом", value: countries.length },
              ...totals.map((value, i) => ({
                label: `Год ${i + 1}, уп.`, value,
              })),
            ]}
          />
          <Products
            list={products}
            sentOnly={!q.all.length}
            name={gen || q.maker[0] || country || "выборка"}
          />
          {!market && (
            <Countries
              list={countries}
              totals={totals}
              onPick={(next) => change({ country: [next] })}
            />
          )}
        </>
      )}
    </Page>
  );
}

function Products({
  list, sentOnly, name,
}: {
  list: ForecastProduct[];
  sentOnly: boolean;
  name: string;
}) {
  const { openCard, openList } = useVpc2();
  const file = useExport();
  const columns = useMemo<Column<ForecastProduct>[]>(() => [
    { id: "gen", label: "МНН", wrap: 170, value: (p) => p.offer.gen },
    { id: "maker", label: "Завод", wrap: 130, value: (p) => p.offer.maker },
    { id: "mc", label: "Страна завода", value: (p) => p.offer.mcountry },
    {
      id: "cat", label: "Кат.", value: (p) => p.offer.cat,
      cell: (p) => <CategoryTag value={p.offer.cat} />,
    },
    { id: "form", label: "Форма", value: (p) => p.offer.form },
    { id: "dose", label: "Доза", value: (p) => p.offer.dose },
    { id: "pack", label: "Уп.", value: (p) => p.offer.pack },
    {
      id: "status", label: "Страны и статус", wrap: 180,
      value: (p) => [...p.status.values()]
        .map((x) => `${x.country} ${x.raw}`).join("; "),
      sort: (p) => p.status.size,
      cell: (p) => (
        <span className="flex flex-wrap gap-1">
          {[...p.status.values()]
            .sort((a, b) => a.country.localeCompare(b.country))
            .map((x) => <OfferChip key={x.id} offer={x} onOpen={openCard} />)}
        </span>
      ),
    },
    {
      id: "forecast", label: "Прогноз на 3 года, уп.", wrap: 260,
      value: (p) => [...p.forecast.values()]
        .map((x) => `${x.country} ${x.fc.join("; ")}`).join(" | "),
      sort: (p) => p.total,
      cell: (p) => <Forecasts product={p} />,
    },
    { id: "total", label: "Σ 3 года", num: true, value: (p) => p.total },
    {
      id: "last", label: "Последний", value: (p) => fmtDay(p.last),
      sort: (p) => p.last, tip: "Когда прогноз отправляли в последний раз",
    },
  ], [openCard]);
  const table = useTable(list, columns, { id: "total", dir: -1 });
  return (
    <SectionCard
      title="Продукты и прогнозы"
      note="По каждой стране последний отправленный прогноз. Перечёркнут, если позиция остановлена."
      right={file.allowed && (
        <ExcelButton
          disabled={!list.length}
          onClick={() => file.excel(
            `прогнозы_${name}`, [forecastSheet(table.sorted, sentOnly)],
            list.length,
          )}
        />
      )}
    >
      <DataTable
        table={table}
        rowKey={(p) => p.key}
        onRow={(p) => openList(
          [p.offer.gen, p.offer.form, p.offer.dose, p.offer.maker].join(", "),
          p.rows,
        )}
      />
    </SectionCard>
  );
}

function Forecasts({ product }: { product: ForecastProduct }) {
  const sent = [...product.forecast.values()]
    .sort((a, b) => a.country.localeCompare(b.country));
  if (!sent.length) return <span className="text-faint">—</span>;
  return (
    <span className="grid grid-cols-[auto_1fr_auto] gap-x-2.5 gap-y-0.5 tabular-nums">
      {sent.map((x) => {
        const status = product.status.get(x.country)!;
        const stopped = status.kind === "stopped";
        return (
          <span
            key={x.id}
            className="contents"
          >
            <b className="font-semibold">{x.country}</b>
            <span
              className={clsx(
                "whitespace-nowrap", stopped && "line-through decoration-faint",
              )}
              data-tip={[
                `${x.country}, № ${x.no}`,
                x.moq && `МОК: ${num(x.moq)}`,
                stopped && `Позиция остановлена: ${status.raw}`,
              ].filter(Boolean).join("\n")}
            >
              {x.fc.map((v) => num(v)).join(" / ")}
            </span>
            <span className="text-xs text-faint">{fmtDay(x.poD)}</span>
          </span>
        );
      })}
    </span>
  );
}

function Countries({
  list, totals, onPick,
}: {
  list: ForecastCountry[];
  totals: number[];
  onPick: (country: string) => void;
}) {
  const columns = useMemo<Column<ForecastCountry>[]>(() => [
    {
      id: "country", label: "Страна", value: (c) => c.country,
      cell: (c) => <CountryCode code={c.country} />,
      foot: () => "Итого",
    },
    {
      id: "products", label: "Продуктов", num: true, value: (c) => c.products,
      foot: (rows) => num(sum(rows.map((c) => c.products))),
    },
    ...[0, 1, 2].map((k): Column<ForecastCountry> => ({
      id: `y${k}`, label: `Год ${k + 1}`, num: true,
      value: (c) => c.years[k], foot: () => num(totals[k]),
    })),
    {
      id: "total", label: "Σ 3 года", num: true, value: (c) => c.total,
      foot: () => num(sum(totals)),
    },
    {
      id: "registered", label: "С РУ", num: true, value: (c) => c.registered,
      tip: "Сколько из этих продуктов в стране уже зарегистрировано",
    },
    {
      id: "stopped", label: "Стоп", num: true, value: (c) => c.stopped,
      tip: "Сколько из этих продуктов в стране остановлено",
    },
    {
      id: "last", label: "Последний прогноз", value: (c) => fmtDay(c.last),
      sort: (c) => c.last,
    },
  ], [totals]);
  const table = useTable(list, columns, { id: "total", dir: -1 });
  return (
    <SectionCard
      title="Итого по странам"
      note="Нажмите на строку, чтобы оставить только эту страну"
    >
      <DataTable
        foot
        table={table}
        rowKey={(c) => c.country}
        onRow={(c) => onPick(c.country)}
      />
    </SectionCard>
  );
}
