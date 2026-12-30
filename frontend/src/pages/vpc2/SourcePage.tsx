import { useDeferredValue, useMemo } from "react";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { EmptyCard } from "../../components/ui/states";
import { SectionCard } from "../../components/vpc/insight";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  ExcelButton, Picker, SearchBox, Subtitle, Toolbar,
} from "../../components/vpc2/controls";
import { CategoryTag, OfferChip } from "../../components/vpc2/tags";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import { formatInt } from "../../lib/format";
import { optionsOf } from "../../lib/vpc2/filters";
import { type MakerRow, bestStage, makerRows } from "../../lib/vpc2/makers";
import { ST } from "../../lib/vpc2/model";
import { countBy, short } from "../../lib/vpc2/util";
import { listSheet } from "../../lib/vpc2/xlsx";

interface Query {
  text: string;
  group: string[];
  form: string[];
  country: string[];
  category: string[];
}

export default function SourcePage() {
  const { model, market } = useVpc2();
  const initial: Query = {
    text: "", group: [], form: [], country: market ? [market] : [],
    category: [],
  };
  const [query, setQuery] = useKept<Query>("source", initial);
  const text = useDeferredValue(query.text.trim().toUpperCase());
  const change = (patch: Partial<Query>) => setQuery({ ...query, ...patch });
  const [group, form, country, category] = [
    query.group[0], query.form[0], query.country[0], query.category[0],
  ];
  const all = model.offers;
  const enough = text.length >= 3;

  const [mono, combo] = useMemo(() => {
    const hit = enough ? all.filter((x) => x.genU.includes(text)
      && (!group || x.fg === group) && (!form || x.form === form)
      && (!category || x.cat === category)) : [];
    return [hit.filter((x) => !x.combo), hit.filter((x) => x.combo)];
  }, [all, enough, text, group, form, category]);
  const makers = useMemo(() => makerRows(mono), [mono]);
  const combined = useMemo(() => makerRows(combo), [combo]);
  const categories = countBy(makers, (m) => m.cat);

  const hints = useMemo(() => {
    if (text.length < 2 || all.some((x) => x.genU === text)) return [];
    return optionsOf(all.filter((x) => x.genU.includes(text)), (x) => x.gen)
      .slice(0, 8);
  }, [all, text]);

  return (
    <Page maxWidth={1440}>
      <PageHeader title="Поиск источника" subtitle={<Subtitle count={all.length} />} />
      <Toolbar
        onReset={JSON.stringify(query) === JSON.stringify(initial)
          ? null : () => setQuery(initial)}
      >
        <SearchBox
          wide
          autoFocus
          value={query.text}
          onChange={(value) => change({ text: value })}
          placeholder="МНН, минимум 3 буквы"
        />
        <Picker
          label="Группа форм"
          value={query.group}
          options={() => optionsOf(all, (x) => x.fg)}
          onChange={(value) => change({ group: value, form: [] })}
        />
        <Picker
          label="Форма"
          value={query.form}
          options={() => optionsOf(
            group ? all.filter((x) => x.fg === group) : all, (x) => x.form,
          )}
          onChange={(value) => change({ form: value })}
        />
        <Picker
          label="Категория завода"
          value={query.category}
          options={() => optionsOf(all, (x) => x.cat)}
          onChange={(value) => change({ category: value })}
        />
        <Picker
          label="Выделить страну"
          value={query.country}
          options={() => optionsOf(all, (x) => x.country)}
          onChange={(value) => change({ country: value })}
        />
      </Toolbar>
      {hints.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="text-faint">Возможно, вы ищете:</span>
          {hints.map((h) => (
            <button
              key={h.value}
              type="button"
              onClick={() => change({ text: h.value })}
              className="tr-soft max-w-80 truncate rounded-full border-0 bg-surface px-3 py-1.5 hover:bg-seg"
            >
              {h.value} <span className="text-faint">{h.count}</span>
            </button>
          ))}
        </div>
      )}
      {!enough ? (
        <EmptyCard
          title="Введите МНН"
          description="Покажем все заводы, с которыми уже работали по этому веществу, и как далеко дошли в каждой стране."
        />
      ) : (
        <>
          <Kpis
            cols={country ? 6 : 5}
            items={[
              { label: "Заводов, монопрепарат", value: makers.length },
              {
                label: "НПП", value: categories.get("НПП") ?? 0,
                note: "партнёры",
              },
              {
                label: "НПП-", value: categories.get("НПП-") ?? 0,
                note: "бывшие партнёры",
              },
              {
                label: "УДС", value: categories.get("УДС") ?? 0,
                note: "переговоры",
              },
              {
                label: "Где-то зарегистрировано",
                value: makers.filter((m) => m.results).length,
                note: `комбинации: ${formatInt(combined.length)} заводов`,
              },
              ...(country ? [{
                label: `Уже есть по ${country}`,
                value: mono.filter((x) => x.country === country).length,
                note: "позиций",
              }] : []),
            ]}
          />
          <MakersCard
            title={`Монопрепарат: ${text}`}
            note="Сначала партнёры, затем бывшие партнёры и УДС"
            rows={makers}
            country={country}
          />
          {combined.length > 0 && (
            <MakersCard
              combo
              title={`Комбинации с ${text}`}
              note="Отдельно, чтобы не смешивать с монопрепаратом"
              rows={combined}
              country={country}
            />
          )}
        </>
      )}
    </Page>
  );
}

function MakersCard({
  title, note, rows, country, combo = false,
}: {
  title: string;
  note: string;
  rows: MakerRow[];
  country?: string;
  combo?: boolean;
}) {
  const { openCard, openList } = useVpc2();
  const file = useExport();
  const columns = useMemo<Column<MakerRow>[]>(() => [
    { id: "maker", label: "Завод", value: (m) => m.maker, wrap: 140 },
    { id: "mc", label: "Страна", value: (m) => m.mc },
    {
      id: "cat", label: "Кат.", value: (m) => m.cat,
      sort: (m) => m.rank * 100 - m.best - (m.results ? 50 : 0),
      cell: (m) => <CategoryTag value={m.cat} />,
      tip: "Порядок: категория, затем есть ли регистрация и как далеко дошли",
    },
    ...(combo ? [{
      id: "gens", label: "МНН", wrap: 180,
      value: (m: MakerRow) => m.gens.join("; "),
    }] : []),
    {
      id: "forms", label: "Формы и дозы", wrap: 180,
      value: (m) => m.forms.join("; "),
    },
    {
      id: "best", label: "Дальше всего", sort: (m) => m.best,
      value: (m) => (m.best < 0 ? "—" : ST[m.best].key),
      cell: (m) => (
        <span data-tip={bestStage(m.best)}>
          {m.best < 0 ? "—" : ST[m.best].key}
        </span>
      ),
      tip: "Самый дальний этап, до которого дошли с этим заводом",
    },
    { id: "n", label: "Поз.", num: true, value: (m) => m.rows.length },
    { id: "results", label: "РУ", num: true, value: (m) => m.results },
    { id: "active", label: "В работе", num: true, value: (m) => m.active },
    { id: "stopped", label: "Стоп", num: true, value: (m) => m.stopped },
    {
      id: "countries", label: "По странам", wrap: 220,
      value: (m) => [...m.byCountry.values()]
        .map((x) => `${x.country} ${x.raw}`).join("; "),
      sort: (m) => m.byCountry.size,
      cell: (m) => (
        <span className="flex flex-wrap gap-1">
          {[...m.byCountry.values()]
            .sort((a, b) => a.country.localeCompare(b.country))
            .map((x) => (
              <OfferChip
                key={x.id}
                offer={x}
                marked={x.country === country}
                onOpen={openCard}
              />
            ))}
        </span>
      ),
    },
    {
      id: "stop", label: "Последняя причина стопа", wrap: 200,
      value: (m) => m.stopComment,
      cell: (m) => (
        <span className="text-xs text-muted" data-tip={m.stopComment || undefined}>
          {short(m.stopComment, 90) || "—"}
        </span>
      ),
    },
  ], [combo, country, openCard]);
  const table = useTable(rows, columns, { id: "cat", dir: 1 });

  return (
    <SectionCard
      title={title}
      note={note}
      right={file.allowed && rows.length > 0 && (
        <ExcelButton
          onClick={() => file.excel(title.replace(": ", "_"), [listSheet(
            title,
            columns.map((c) => c.label),
            table.sorted.map((m) => columns.map((c) => c.value(m))),
            columns.map((c) => (c.num ? 9 : c.wrap ? 34 : 14)),
            columns.flatMap((c, i) => (c.wrap ? [i] : [])),
          )], rows.length)}
        />
      )}
    >
      <DataTable
        table={table}
        rowKey={(m) => m.maker}
        onRow={(m) => openList(`${m.maker}, ${title}`, m.rows)}
      />
    </SectionCard>
  );
}
