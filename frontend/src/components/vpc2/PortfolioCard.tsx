import { type ReactNode, useMemo } from "react";
import { useRecords } from "../../hooks/useRecords";
import { useVpc2 } from "../../hooks/useVpc2";
import {
  type PortfolioYear, type Product, type Refusal, balanced, classText,
  portfolioStats, refusals,
} from "../../lib/vpc2/portfolio";
import {
  markTone, productRecords, tableRecords,
} from "../../lib/vpc2/records";
import type { PortfolioRef } from "../../lib/vpc2/types";
import {
  countBy, num, pct, ranked, sum, uniq,
} from "../../lib/vpc2/util";
import { SectionCard } from "../vpc/insight";
import { Kpis } from "./Kpis";
import { type MiniRow, MiniTable } from "./MiniTable";
import { ActionButton, CountLink } from "./controls";

const NO_CLASS = "без класса";

export function PortfolioCard({
  code, data, switcher,
}: {
  code: string;
  data: PortfolioRef;
  switcher?: ReactNode;
}) {
  const { built } = useVpc2().model;
  const show = useRecords();
  const stats = useMemo(() => portfolioStats(data, built), [data, built]);
  const { years, problems } = stats;
  const open = (title: string, list: Product[]) =>
    show(productRecords(`${code}: ${title}`, list, data));
  const fromBase = years[0].added.length + years[0].removed.length === 0;
  const counted = years.filter((y, k) => !y.forecast && (k > 0 || !fromBase));
  const actual = years.filter((y) => !y.forecast);
  const first = fromBase ? years[0].end.length : years[0].start.length;
  const last = actual.at(-1) ?? years[0];
  const flow = (of: (y: PortfolioYear) => Product[]) => counted.flatMap(of);
  const [added, removed, returned] = [
    flow((y) => y.added), flow((y) => y.removed), flow((y) => y.returned),
  ];
  const span = counted.length
    ? uniq([counted[0].year, last.year]).join("–") : String(last.year);
  const classes = ranked(countBy(
    years.flatMap((y) => [...y.start, ...y.end, ...y.added, ...y.removed]),
    (p) => p.cls,
  )).map(([c]) => c).filter(Boolean).slice(0, 3);
  if (years.some((y) => [...y.added, ...y.removed].some((p) => !p.cls))) {
    classes.push("");
  }
  const withReturned = years.some((y) => y.returned.length);
  const extra = years.flatMap((y) => [
    { label: `${y.year}: РУ получено, ещё не в продаже`, list: y.approved },
    { label: `${y.year}: под вопросом`, list: y.unclear },
  ]).filter((x) => x.list.length);
  const net = last.end.length - first;

  const rows = years.map((y, k): MiniRow => {
    const known = k > 0 || !fromBase;
    const link = (key: string, title: string, list: Product[]) => (known
      ? (
        <CountLink
          key={key}
          value={list.length}
          onClick={() => open(`${title}, ${y.year}`, list)}
        />
      ) : <span key={key} className="text-faint">—</span>);
    const split = (title: string, list: Product[]) => classes.map((c) =>
      link(`${title}${c}`, `${title} ${c || NO_CLASS}`,
        list.filter((p) => p.cls === c)));
    return {
      id: String(y.year),
      tone: y.forecast ? "accent" : undefined,
      cells: [
        <span key="year" className="whitespace-nowrap">
          <b className="font-semibold">{y.year}</b>
          <span className="ml-1.5 text-xs text-faint">
            {y.forecast ? "прогноз" : known ? "" : "база"}
          </span>
        </span>,
        link("start", "на начало года", y.start),
        link("added", "новые", y.added),
        ...split("новые", y.added),
        ...(withReturned
          ? [link("returned", "вернулись после снятия", y.returned)] : []),
        link("removed", "ушли", y.removed),
        ...split("ушли", y.removed),
        <CountLink
          key="end"
          value={y.end.length}
          onClick={() => open(`на конец ${y.year}`, y.end)}
        />,
        known ? pct(y.kept.length, y.start.length) : "—",
        <span key="classes" className="whitespace-nowrap">
          {classText(y.end, " ") || "—"}
        </span>,
      ],
    };
  });
  const parts = (prefix: string) => classes.map((c) => ({
    id: prefix + c, num: true, label: c || NO_CLASS,
  }));
  const fits = !problems.length
    && years.every((y, k) => (k === 0 && fromBase) || balanced(y));

  return (
    <SectionCard
      title={`Портфель ${code} по годам`}
      note={`По файлу «${data.file}», ведётся вручную`}
      right={switcher}
    >
      <Kpis
        look="inner"
        cols={years.length > actual.length ? 4 : 3}
        items={[
          {
            label: `Портфель на конец ${last.year}`, value: last.end.length,
            note: `${net >= 0 ? "+" : "−"}${num(Math.abs(net))} к ${fromBase ? "концу" : "началу"} ${years[0].year}, было ${num(first)}`,
            onClick: () => open(`на конец ${last.year}`, last.end),
          },
          {
            label: `Новых за ${span}`, value: added.length, tone: "good",
            note: [
              `в среднем ${Math.round(added.length / Math.max(1, counted.length))} в год`,
              returned.length && `ещё ${returned.length} вернулись`,
            ].filter(Boolean).join(", "),
            onClick: () => open(`новые за ${span}`, added),
          },
          {
            label: `Ушли за ${span}`, value: removed.length, tone: "bad",
            note: removed.length
              ? `на 1 ушедший пришло ${(added.length / removed.length).toFixed(1).replace(".", ",")} новых`
              : undefined,
            onClick: () => open(`ушли за ${span}`, removed),
          },
          ...years.filter((y) => y.forecast).slice(0, 1).map((y) => ({
            label: `Прогноз на ${y.year}`, value: y.end.length,
            note: [
              `+${y.added.length} новых`, `−${y.removed.length} уйдут`,
              y.unclear.length && `${y.unclear.length} под вопросом`,
            ].filter(Boolean).join(", "),
            onClick: () => open(`прогноз на ${y.year}`, y.end),
          })),
        ]}
      />
      <MiniTable
        columns={[
          { id: "year", label: "Год" },
          { id: "start", label: "На начало", num: true },
          { id: "added", label: "+ Новые", num: true, edge: true },
          ...parts("added"),
          ...(withReturned ? [{
            id: "returned", label: "Вернулись", num: true, edge: true,
            tip: "Были сняты с портфеля и снова вернулись, это не новые продукты",
          }] : []),
          { id: "removed", label: "− Ушли", num: true, edge: true },
          ...parts("removed"),
          { id: "end", label: "= На конец", num: true, edge: true },
          {
            id: "kept", label: "Сохранено", num: true,
            tip: "Сколько продуктов с начала года остались в портфеле",
          },
          { id: "classes", label: "Классы на конец", num: true },
        ]}
        rows={rows}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-2">
        <span className={fits ? "text-pos" : "text-bad-ink"}>
          {fits
            ? "Сходится по всем годам: на начало + новые − ушли = на конец"
            : problems.length
              ? `В файле не сходятся отметки: ${num(problems.length)}`
              : "На начало + новые − ушли не равно «на конец»: проверьте отметки в файле"}
        </span>
        {problems.length > 0 && (
          <ActionButton
            onClick={() => show({
              title: `Что поправить в портфеле ${code}`,
              note: `Файл «${data.file}». Без этих правок «на начало + новые − ушли» не совпадает с «на конец».`,
              head: ["ТМ", "МНН", "Что не так", ...data.years.map(String)],
              rows: problems.map(({ product: p, why }) =>
                [p.tm, p.mnn, why, ...p.marks]),
              wide: [2],
              tone: markTone,
            })}
          >
            Что поправить
          </ActionButton>
        )}
        {extra.map((x) => (
          <span key={x.label}>
            {x.label} —{" "}
            <CountLink
              value={x.list.length}
              onClick={() => open(x.label, x.list)}
            />
          </span>
        ))}
        {data.mop && data.mop.rows.length > 0 && (
          <ActionButton
            onClick={() => show(tableRecords(
              `${code}: в МОП, обсуждается с ПК`, data.mop!, data.file,
            ))}
          >
            В МОП, обсуждается с ПК: {num(data.mop.rows.length)}
          </ActionButton>
        )}
      </div>
    </SectionCard>
  );
}

export function RefusalsCard({
  code, data,
}: {
  code: string;
  data: PortfolioRef;
}) {
  const show = useRecords();
  const list = useMemo(() => refusals(data), [data]);
  if (!list.length) return null;
  const categories = ranked(countBy(list, (r) => r.cat));
  const classes = ranked(countBy(list, (r) => r.cls));
  const open = (title: string, rows: Refusal[]) => show({
    title: `${code}: отказы, ${title}`,
    note: `${num(rows.length)} молекул, лист «${data.refusals!.sheet}» файла «${data.file}»`,
    head: [
      "МНН", "Комментарий", "Категория отказа", "Форма", "Доза", "Класс",
      "Страна завода", "Завод",
    ],
    rows: rows.map((r) =>
      [r.mnn, r.cmt, r.cat, r.form, r.dose, r.cls, r.mc, r.mk]),
    wide: [1],
  });
  const link = (key: string, title: string, rows: Refusal[]) => (
    <CountLink
      key={key}
      value={rows.length}
      onClick={() => open(title, rows)}
    />
  );
  return (
    <SectionCard
      title={`Отказы по молекулам ${code}`}
      note={`${num(sum(categories.map(([, n]) => n)))} молекул обсудили и отменили`}
    >
      <MiniTable
        columns={[
          { id: "cls", label: "Класс" },
          ...categories.map(([c]) => ({ id: c, label: c, num: true })),
          { id: "total", label: "Всего", num: true, edge: true },
        ]}
        rows={[
          ...classes.map(([c]): MiniRow => {
            const own = list.filter((r) => r.cls === c);
            const name = c || NO_CLASS;
            return {
              id: name,
              cells: [
                name,
                ...categories.map(([cat]) => link(
                  cat, `${name}, ${cat}`, own.filter((r) => r.cat === cat),
                )),
                link("total", name, own),
              ],
            };
          }),
          {
            id: "all", tone: "total",
            cells: [
              "Всего",
              ...categories.map(([cat, n]) => (
                <span key={cat} className="whitespace-nowrap">
                  {link(cat, cat, list.filter((r) => r.cat === cat))}
                  <span className="ml-1.5 text-xs font-normal text-faint">
                    {pct(n, list.length)}
                  </span>
                </span>
              )),
              link("total", "все", list),
            ],
          },
        ]}
      />
    </SectionCard>
  );
}
