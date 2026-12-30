import { type ReactNode, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import clsx from "clsx";
import { getOfferCard } from "../../api/vpc";
import { useFetch } from "../../hooks/useFetch";
import {
  type ListOptions, useExport, useVpc2,
} from "../../hooks/useVpc2";
import { type Column, useTable } from "../../hooks/useTable";
import { formatInt } from "../../lib/format";
import { PRICE_SOURCES, formatPrice } from "../../lib/vpc";
import { fmtDay } from "../../lib/vpc2/dates";
import {
  DATE_COLS, ST, rankOf, statusText,
} from "../../lib/vpc2/model";
import { LIST_COLUMNS } from "../../lib/vpc2/offerColumns";
import type { Offer } from "../../lib/vpc2/types";
import { listSheet } from "../../lib/vpc2/xlsx";
import { PanelSection } from "../ui/SidePanel";
import { ErrorNote, Loading } from "../ui/states";
import { DataTable } from "./DataTable";
import { ActionButton, ExcelButton } from "./controls";
import { CategoryTag, Holder, StatusTag } from "./tags";

function Facts({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) {
  const filled = items.filter((i) => i.value != null && i.value !== "");
  if (!filled.length) {
    return <span className="text-sm text-faint">Нет данных</span>;
  }
  return (
    <dl className="m-0 grid grid-cols-[170px_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm max-md:grid-cols-[120px_minmax(0,1fr)]">
      {filled.map((i) => (
        <div key={i.label} className="contents">
          <dt className="text-faint">{i.label}</dt>
          <dd className="m-0 break-words">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function OfferDetails({ offer }: { offer: Offer }) {
  const card = useFetch(
    (signal) => getOfferCard(offer.id, {}, signal), [offer.id],
    "Не удалось загрузить остальные поля",
  );
  const data = card.data;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <StatusTag offer={offer} />
        <span>{statusText(offer)}</span>
        {offer.days != null && (
          <span className="text-faint">
            {formatInt(offer.days)} дн.
            {offer.norm != null && ` при норме ${offer.norm}`}
          </span>
        )}
        {offer.stuck && (
          <span className="rounded-full bg-bad-tint px-2 py-0.5 text-xs font-semibold text-bad-ink">
            +{formatInt(offer.over!)} дн.
          </span>
        )}
      </div>
      <PanelSection title="Предложение">
        <Facts
          items={[
            { label: "МНН", value: offer.gen },
            {
              label: "Форма, доза, упаковка",
              value: [offer.form, offer.dose, offer.pack]
                .filter(Boolean).join(", "),
            },
            { label: "Страна поиска", value: offer.country },
            {
              label: "Завод",
              value: (
                <span className="flex flex-wrap items-center gap-1.5">
                  {offer.maker}, {offer.mcountry}
                  <CategoryTag value={offer.cat} />
                </span>
              ),
            },
            { label: "Мяч у", value: <Holder offer={offer} /> },
            { label: "БДМ", value: offer.bdm },
            { label: "Аналитик", value: offer.an },
            { label: "ДРУ", value: offer.dru },
            { label: "Создано", value: fmtDay(offer.created) },
            {
              label: "Причина остановки",
              value: offer.reason
                ? `${offer.reason}, ${offer.lossGroup.toLowerCase()}` : "",
            },
          ]}
        />
      </PanelSection>
      {offer.cmt && (
        <PanelSection title="Комментарий" note={fmtDay(offer.cmtd)}>
          <p className="m-0 whitespace-pre-line break-words rounded-xl bg-accent-tint px-3.5 py-2.5 text-sm">
            {offer.cmt}
          </p>
        </PanelSection>
      )}
      <PanelSection title="Прохождение этапов" gap={6}>
        <Timeline offer={offer} />
      </PanelSection>
      {card.error && <ErrorNote>{card.error}</ErrorNote>}
      {!data && !card.error && <Loading className="py-4" />}
      {data && (
        <>
          <PanelSection title="Цены">
            <Facts
              items={[
                {
                  label: "Согл. цена",
                  value: data.price_agreed == null ? "—"
                    : `${formatPrice(data.price_agreed)} `
                      + (data.agreed_currency ?? ""),
                },
                {
                  label: "Цена в USD",
                  value: data.price_usd == null
                    ? "—" : `${formatPrice(data.price_usd)} USD`,
                },
                ...["our1", "our2"].map((key) => ({
                  label: PRICE_SOURCES[key],
                  value: data.prices[key] == null ? null
                    : `${formatPrice(data.prices[key])} ${data.currency ?? ""}`,
                })),
              ]}
            />
          </PanelSection>
          {data.conditions.length > 0 && (
            <PanelSection title="Условия">
              <Facts items={data.conditions} />
            </PanelSection>
          )}
          {data.other.length > 0 && (
            <PanelSection title="Прочие поля">
              <Facts items={data.other} />
            </PanelSection>
          )}
        </>
      )}
    </>
  );
}

function Timeline({ offer }: { offer: Offer }) {
  const steps = DATE_COLS.map((d, j) => {
    const day = offer.dates[j];
    const before = offer.dates.slice(0, j).findLast((v) => v != null);
    return {
      ...d, day, gap: day != null && before != null ? day - before : null,
    };
  });
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {steps.map((s) => (
        <li key={s.col} className="flex items-center gap-3 py-1.5 text-sm">
          <span
            className={clsx(
              "size-3 shrink-0 rounded-full",
              s.day == null
                ? "border-[1.5px] border-line-strong" : "bg-st-work",
            )}
          />
          <span className={clsx("flex-1", s.day == null && "text-faint")}>
            {s.col} {ST[s.si].name}
          </span>
          <span className="tabular-nums text-muted">
            {s.day == null ? "—" : fmtDay(s.day)}
          </span>
          <span className="w-20 text-right text-xs tabular-nums text-faint">
            {s.gap == null ? "" : `+${formatInt(s.gap)} дн.`}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function OfferListPanel({
  title, offers, options = {},
}: {
  title: string;
  offers: Offer[];
  options?: ListOptions;
}) {
  const { openCard } = useVpc2();
  const file = useExport();
  const { target } = options;
  const columns = useMemo<Column<Offer>[]>(() => LIST_COLUMNS.map((c) => (
    c.id === "country" && target ? {
      ...c,
      sort: (x) => [
        x.country === target ? 0 : 1,
        String(9999 - rankOf(x)).padStart(5, "0"), x.country, x.maker,
      ].join("|"),
      cell: (x) => (x.country === target ? <b>{x.country}</b> : x.country),
    } : c
  )), [target]);
  const table = useTable(
    offers, columns, options.sort ?? { id: "country", dir: 1 }, 200,
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 text-sm text-muted-2">
        <span>
          {formatInt(offers.length)} поз.
        </span>
        {file.allowed && (
          <ExcelButton
            onClick={() => file.excel("список", [listSheet(
              title,
              columns.map((c) => c.label),
              table.sorted.map((x) => columns.map((c) => c.value(x))),
              [8, 18, 30, 11, 14, 8, 26, 8, 8, 12, 8, 12, 22, 60],
              [13],
            )], offers.length)}
          />
        )}
      </div>
      <DataTable
        table={table}
        rowKey={(x) => x.id}
        onRow={openCard}
        maxHeight={5000}
      />
    </div>
  );
}

export function TextPanel({ note, text }: { note: string; text: string }) {
  const [value, setValue] = useState(text);
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("done");
    } catch (e) {
      console.warn("Буфер обмена недоступен", e);
      setState("failed");
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm text-muted-2">{note}</span>
      <div className="flex items-center gap-3">
        <ActionButton
          primary
          onClick={copy}
          icon={state === "done" ? <Check size={14} /> : <Copy size={14} />}
        >
          {state === "done" ? "Скопировано" : "Скопировать"}
        </ActionButton>
        {state === "failed" && (
          <span className="text-sm text-bad-ink">
            Браузер не дал скопировать. Выделите текст и нажмите Ctrl+C
          </span>
        )}
      </div>
      <textarea
        aria-label="Текст"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setState("idle");
        }}
        className="min-h-[60vh] w-full resize-y rounded-inner border border-line-strong p-4 font-mono text-[13px] leading-relaxed outline-none focus:border-accent"
      />
    </div>
  );
}
