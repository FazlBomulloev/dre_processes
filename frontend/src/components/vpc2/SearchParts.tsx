import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useVpc2 } from "../../hooks/useVpc2";
import { counted } from "../../lib/vpc2/util";
import {
  type Bucket, type Repeat, type SearchRow, bucketOf, bucketRank, hereText,
} from "../../lib/vpc2/searches";
import { drawTopReport, toPng } from "../../lib/vpc2/topReport";
import { PanelSection } from "../ui/SidePanel";
import { ErrorNote, Loading } from "../ui/states";
import { DataTable } from "./DataTable";
import { ActionButton } from "./controls";
import { OfferChip } from "./tags";

export function BucketTag({
  id, label, tip,
}: {
  id: Bucket;
  label?: string;
  tip?: string;
}) {
  const info = bucketOf(id);
  return (
    <span
      data-tip={tip}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-subtle px-2.5 py-0.5 text-xs font-medium"
    >
      <span
        className="size-[7px] rounded-full"
        style={{ background: info.color }}
      />
      {label ?? info.short}
    </span>
  );
}

export function RepeatDetails({ repeat }: { repeat: Repeat }) {
  const { openCard } = useVpc2();
  const columns = useMemo<Column<SearchRow>[]>(() => [
    { id: "id", label: "ID", num: true, value: (x) => Number(x.id) || x.id },
    { id: "country", label: "Страна", value: (x) => x.country },
    { id: "form", label: "Форма", value: (x) => x.form },
    { id: "dose", label: "Доза", value: (x) => x.dose, wrap: 90 },
    { id: "curator", label: "Куратор", value: (x) => x.curator },
    { id: "age", label: "Дней", num: true, value: (x) => x.age },
    { id: "status", label: "Статус КВПП", value: (x) => x.status },
    {
      id: "bucket", label: "Итог по ВПЦ",
      value: (x) => bucketOf(x.bucket).short,
      sort: (x) => bucketRank(x.bucket),
      cell: (x) => <BucketTag id={x.bucket} />,
    },
    { id: "here", label: "Заводы в стране", value: hereText, wrap: 220 },
  ], []);
  const table = useTable(repeat.items, columns, { id: "bucket", dir: 1 });
  return (
    <>
      <p className="m-0 rounded-xl bg-accent-tint px-4 py-3 text-sm">
        {repeat.advice}
      </p>
      <PanelSection title="Поиски" note={`${repeat.items.length}`}>
        <DataTable table={table} rowKey={(x) => x.index} maxHeight={2000} />
      </PanelSection>
      <PanelSection
        title="Действующие источники в ВПЦ"
        note={`${repeat.sources.length}`}
      >
        <div className="flex flex-wrap gap-1.5">
          {repeat.sources.map((s) => (
            <OfferChip
              key={s.offer.id}
              offer={s.offer}
              label={`${s.offer.maker}, ${s.countries.join(", ")}`}
              onOpen={openCard}
            />
          ))}
          {!repeat.sources.length && (
            <span className="text-sm text-faint">
              Ни один завод не в работе ни в одной стране
            </span>
          )}
        </div>
      </PanelSection>
    </>
  );
}

export function TopReport({ rows }: { rows: Repeat[] }) {
  const { model } = useVpc2();
  const file = useExport();
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let url = "";
    let stale = false;
    drawTopReport(rows, model.built).then(toPng).then(
      (blob) => {
        if (stale) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      },
      (e: unknown) => {
        if (!stale) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [rows, model.built]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!image) return <Loading className="py-16" label="Рисуем отчёт…" />;
  const copy = async () => {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": image.blob }),
      ]);
      setCopied(true);
    } catch (e) {
      console.warn("Не удалось скопировать картинку", e);
      setError("Браузер не дал скопировать картинку. Скачайте PNG");
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton
          primary
          onClick={copy}
          icon={copied ? <Check size={14} /> : <Copy size={14} />}
        >
          {copied ? "Скопировано" : "Скопировать картинку"}
        </ActionButton>
        {file.allowed && (
          <ActionButton
            icon={<Download size={14} />}
            onClick={() => file.image("ТОП_поиски", image.blob)}
          >
            Скачать PNG
          </ActionButton>
        )}
        <span className="text-sm text-muted-2">
          {counted(rows.length, "поиск", "поиска", "поисков")}, картинку можно вставить в Telegram
        </span>
      </div>
      <img
        src={image.url}
        alt="Отчёт по приоритетным поискам"
        className="w-full rounded-inner border border-line-strong"
      />
    </div>
  );
}
