import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useRecords } from "../../hooks/useRecords";
import { useKept, useVpc2 } from "../../hooks/useVpc2";
import { type Range, fmtDay, rangeText } from "../../lib/vpc2/dates";
import { applyFilters, optionsOf } from "../../lib/vpc2/filters";
import {
  type FunnelQuery, MAIN_COUNTRIES, type Metrics,
  conversion,
  metrics, rangeOf, scopeText,
} from "../../lib/vpc2/funnel";
import { ST, stageIndex } from "../../lib/vpc2/model";
import {
  addedInRange, classText, portfolioStats,
} from "../../lib/vpc2/portfolio";
import { productRecords, tableRecords } from "../../lib/vpc2/records";
import {
  type SearchSummary, buildSearches, searchSummary,
} from "../../lib/vpc2/searches";
import type { Offer } from "../../lib/vpc2/types";
import { num, pct, uniq } from "../../lib/vpc2/util";
import { SectionCard, Seg } from "../vpc/insight";
import { CountryCode } from "../vpc/chips";
import { Empty } from "./FunnelDetails";
import { FunnelSteps, StandingNow } from "./FunnelSteps";
import { type KpiItem, Kpis } from "./Kpis";
import {
  type MiniColumn, type MiniRow, MiniTable,
} from "./MiniTable";
import { PortfolioCard, RefusalsCard } from "./PortfolioCard";
import { CountLink, Picker } from "./controls";

const COMPARED_STAGES = ["Вб", "ПО", "АЦ", "ПцКк", "Кк", "ПцР"];

type Open = (title: string, offers: Offer[]) => void;

const products = (rows: Offer[]) => uniq(rows.map((x) => x.pk)).length;

export function FunnelSummary({
  query, country, onOpen,
}: {
  query: FunnelQuery;
  country: string | undefined;
  onOpen: Open;
}) {
  const { filtered, model, market } = useVpc2();
  const { built, ref } = model;
  const m = useMemo(
    () => metrics(filtered, query, built), [filtered, query, built],
  );
  const range = rangeOf(query, built);
  const scope = scopeText(query, built);
  const where = country ?? "все страны";
  const open: Open = (title, offers) =>
    onOpen(`${title}, ${where}`, offers);
  const codes = Object.keys(ref.portfolio);
  const [picked, setPicked] = useState(codes[0]);
  const code = country ?? picked;
  const portfolio = code ? ref.portfolio[code] : undefined;

  return (
    <>
      <Figures m={m} country={country} range={range} onOpen={open} />
      <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5 max-xl:grid-cols-1">
        <SectionCard
          title={`Воронка, ${where}`}
          note={`Считаются ${query.unit === "prod" ? "продукты, каждый на самом дальнем этапе среди своих заводов" : "позиции: продукт у конкретного завода"}; ${scope}`}
        >
          {m.units.length
            ? <Stages m={m} onOpen={open} /> : <Empty />}
        </SectionCard>
        <SectionCard title="Где стоят сейчас" note="В работе на этапе">
          {m.units.length ? (
            <StandingNow
              stages={m.stages.filter((s) => !ST[s.si].result)}
              onOpen={open}
            />
          ) : <Empty />}
        </SectionCard>
      </div>
      <SearchesCard country={country} range={range} />
      {portfolio && (
        <>
          <PortfolioCard
            key={code}
            code={code}
            data={portfolio}
            switcher={!country && codes.length > 1 && (
              <Seg
                label="Страна портфеля"
                options={codes.map((c) => ({ value: c, label: c }))}
                value={code}
                onChange={setPicked}
              />
            )}
          />
          <RefusalsCard key={`refusals-${code}`} code={code} data={portfolio} />
        </>
      )}
      {(!market || uniq(model.offers.map((x) => x.country)).length > 1) && (
        <Comparison query={query} range={range} onOpen={onOpen} />
      )}
    </>
  );
}

function useAdded(country: string | undefined, range: Range) {
  const { ref, built } = useVpc2().model;
  const portfolio = country ? ref.portfolio[country] : undefined;
  if (!portfolio) return null;
  return {
    portfolio, ...addedInRange(portfolioStats(portfolio, built), range),
  };
}

function Figures({
  m, country, range, onOpen,
}: {
  m: Metrics;
  country: string | undefined;
  range: Range;
  onOpen: Open;
}) {
  const { model } = useVpc2();
  const show = useRecords();
  const added = useAdded(country, range);
  const manual = country ? model.ref.manual_kpi[country] : undefined;
  const period = rangeText(range);

  const registered: KpiItem = manual?.ru_from_portfolio && added ? {
    label: added.years.length
      ? `Добавлено в продажи за ${uniq([added.years[0].year, added.years.at(-1)!.year]).join("–")}`
      : "Добавлено в продажи",
    value: added.products.length,
    note: `включая БАД без регистрации. ${classText(added.products)}`,
    tip: `Из файла портфеля «${added.portfolio.file}»`,
    onClick: () => show(productRecords(
      `${country}: добавлено в продажи`, added.products, added.portfolio,
    )),
  } : {
    label: "Продуктов получили РУ", value: products(m.registered),
    note: `${num(m.registered.length)} РУ по заводам, ${period}`,
    onClick: () => onOpen("Получили РУ", m.registered),
  };
  const now: KpiItem = manual?.reg_now != null ? {
    label: "Сейчас в регистрации", value: manual.reg_now,
    note: "по данным отдела, введено вручную",
    tip: "В ERP этот статус обновляется с опозданием, поэтому цифра задана вручную.",
  } : {
    label: "Сейчас в регистрации", value: m.inRegistration.length,
    note: `ПцР на ${fmtDay(model.built)}`,
    onClick: () => onOpen("Сейчас в регистрации", m.inRegistration),
  };
  return (
    <Kpis
      items={[
        {
          label: "Продуктов рассмотрено в ВПЦ", value: m.products.length,
          note: `${num(m.rows.length)} позиций у заводов`,
          tip: "Уникальные МНН, форма и доза в стране, по которым была хотя бы одна выборка заводу. Это не поиски КВПП.",
          onClick: () => onOpen("Рассмотрено в ВПЦ", m.rows),
        },
        registered,
        now,
        {
          label: "Сейчас на подписании контракта", value: m.signing.length,
          note: `ПцКк на ${fmtDay(model.built)}`,
          onClick: () => onOpen("Сейчас на подписании", m.signing),
        },
      ]}
    />
  );
}

function Stages({ m, onOpen }: { m: Metrics; onOpen: Open }) {
  const stages = m.stages.filter((s) => ST[s.si].key !== "Зя");
  const fits = stages.every((s) =>
    s.stopped.length + s.here.length + s.passed.length === s.reached.length);
  const inactive = m.rows.filter((x) => x.kind === "inactive").length;
  return (
    <>
      <FunnelSteps stages={stages} onOpen={onOpen} />
      <span className="mt-auto border-t border-line pt-3 text-xs leading-relaxed text-muted-2">
        {inactive > 0
          && `Неактуальные контракты (NКк): ${num(inactive)}, считаются дошедшими до «Кк». `}
        Заявки (Зя) не показаны: в ERP этот статус не ведётся.{" "}
        {!fits && "Внимание: суммы по этапам не сходятся."}
      </span>
    </>
  );
}

function SearchesCard({
  country, range,
}: {
  country: string | undefined;
  range: Range;
}) {
  const { model, base } = useVpc2();
  const show = useRecords();
  const searches = useMemo(() => buildSearches(model), [model]);
  if (!searches.rows.length) return null;
  const s = searchSummary(searches.rows, country, range);
  const portfolio = country ? model.ref.portfolio[country] : undefined;
  const dev = portfolio?.dev;
  const share = (n: number) => `${pct(n, s.open)} открытых`;
  return (
    <SectionCard
      title={`Поиски КВПП, ${country ?? "все страны"}`}
      note={`Открытых поисков: ${num(s.open)}${s.cancelled ? `, отменено ${num(s.cancelled)}` : ""}. С датой запроса ${rangeText(range)}`}
      right={(
        <Link
          to={`${base}/searches`}
          className="text-[13px] text-accent hover:text-accent-hover"
        >
          Статус поисков
        </Link>
      )}
    >
      <Kpis
        look="inner"
        cols={5}
        items={[
          {
            label: "Найдено", value: s.found, note: share(s.found),
            tone: "good", tip: "Контракт и дальше в этой стране",
          },
          {
            label: "В работе", value: s.work, note: share(s.work),
            tip: "Выборка и переговоры в этой стране",
          },
          {
            label: "Идёт в других странах", value: s.elsewhere,
            note: share(s.elsewhere),
            tip: "Здесь живого завода нет, но он есть в другой стране",
          },
          dev && portfolio ? {
            label: "В разработке", value: dev.rows.length,
            note: "из файла портфеля",
            onClick: () => show(tableRecords(
              `${country}: в разработке`, dev, portfolio.file,
            )),
          } : {
            label: "В разработке", value: s.development,
            note: share(s.development), tip: "По статусу КВПП",
          },
          {
            label: "Нет вариантов", value: s.none, note: share(s.none),
            tone: "bad", tip: "Живого завода нет нигде в ВПЦ",
          },
        ]}
      />
    </SectionCard>
  );
}

function Comparison({
  query, range, onOpen,
}: {
  query: FunnelQuery;
  range: Range;
  onOpen: Open;
}) {
  const { model, market, filters } = useVpc2();
  const { built, ref } = model;
  const options = useMemo(
    () => optionsOf(model.offers, (x) => x.country), [model],
  );
  const [chosen, setChosen] = useKept<string[]>(
    "funnel-compare",
    uniq([...(market ? [market] : []), ...MAIN_COUNTRIES])
      .filter((c) => options.some((o) => o.value === c)),
  );
  const searches = useMemo(() => buildSearches(model), [model]);
  const list = useMemo(() => {
    const rows = applyFilters(model.offers, filters, "country");
    return chosen.map((c) => {
      const portfolio = ref.portfolio[c];
      return {
        c, portfolio,
        m: metrics(rows.filter((x) => x.country === c), query, built),
        s: searchSummary(searches.rows, c, range),
        added: portfolio
          ? addedInRange(portfolioStats(portfolio, built), range).products
          : null,
      };
    });
  }, [model, filters, chosen, ref, query, built, searches, range]);
  type Item = (typeof list)[number];

  const line = (label: string, cell: (x: Item) => ReactNode): MiniRow => ({
    id: label,
    cells: [label, ...list.map((x) => <span key={x.c}>{cell(x)}</span>)],
  });
  const part = (value: ReactNode, note: ReactNode) => (
    <span className="whitespace-nowrap">
      {value} <span className="text-xs text-faint">{note}</span>
    </span>
  );
  const link = (x: Item, title: string, rows: Offer[]) => (
    <CountLink
      value={rows.length}
      onClick={() => onOpen(`${title}, ${x.c}`, rows)}
    />
  );
  const search = (label: string, of: (s: SearchSummary) => number) =>
    line(label, ({ s }) => (s.open
      ? part(num(of(s)), pct(of(s), s.open)) : "—"));

  const columns: MiniColumn[] = [
    { id: "label", label: "Показатель" },
    ...list.map((x) => ({
      id: x.c, num: true,
      label: <CountryCode code={x.c} />,
    })),
  ];
  const rows: MiniRow[] = [
    { id: "volume", section: "Объём" },
    line("Вошло позиций", (x) => link(x, "Вошли", x.m.rows)),
    line("Уникальных продуктов", (x) => num(x.m.products.length)),
    ...(searches.rows.length ? [
      { id: "searches", section: "Поиски КВПП" },
      line("Открытых поисков", (x) => num(x.s.open)),
      search("Найдено", (s) => s.found),
      search("В работе", (s) => s.work),
      search("Идёт в других странах", (s) => s.elsewhere),
      line("В разработке", ({ s, portfolio }) => {
        if (portfolio?.dev) {
          return part(num(portfolio.dev.rows.length), "файл портфеля");
        }
        return s.open
          ? part(num(s.development), pct(s.development, s.open)) : "—";
      }),
      search("Нет вариантов", (s) => s.none),
    ] : []),
    { id: "conversion", section: "Конверсия" },
    ...["Кк", "Р"].map((key) => line(`До «${key}»`, (x) => {
      const { done, total } = conversion(x.m, key);
      return total
        ? part(
          <b className="font-semibold">{pct(done, total)}</b>,
          `${num(done)} из ${num(total)}`,
        ) : "—";
    })),
    { id: "stops", section: "Доля остановок на этапе" },
    ...COMPARED_STAGES.map((key) => line(ST[stageIndex(key)].name, (x) => {
      const s = x.m.stages.find((v) => v.si === stageIndex(key));
      return s?.reached.length
        ? part(
          pct(s.stopped.length, s.reached.length), num(s.stopped.length),
        ) : "—";
    })),
    line("Больше всего остановок", (x) => {
      const top = x.m.stages.reduce<Metrics["stages"][number] | null>(
        (best, s) => (s.stopped.length > (best?.stopped.length ?? 0)
          ? s : best), null,
      );
      return top
        ? part(
          <b className="font-semibold">{ST[top.si].key}</b>,
          num(top.stopped.length),
        ) : "—";
    }),
    { id: "results", section: "Результат" },
    line("Продуктов получили РУ", (x) => part(
      num(products(x.m.registered)), `${num(x.m.registered.length)} РУ`,
    )),
    line("Сейчас в регистрации", (x) => {
      const manual = ref.manual_kpi[x.c]?.reg_now;
      return manual == null
        ? num(x.m.inRegistration.length) : part(num(manual), "вручную");
    }),
    line("Добавлено в продажи", ({ added }) => (added
      ? part(num(added.length), classText(added, " ")) : "—")),
  ];

  return (
    <SectionCard
      title="Сравнение стран"
      note={`Одинаковые правила для всех; ${scopeText(query, built)}`}
      right={(
        <div className="relative z-10">
          <Picker
            multi
            label="Страны"
            value={chosen}
            options={options}
            onChange={setChosen}
          />
        </div>
      )}
    >
      {list.length ? <MiniTable columns={columns} rows={rows} /> : (
        <span className="py-8 text-center text-sm text-faint">
          Выберите страны
        </span>
      )}
    </SectionCard>
  );
}
