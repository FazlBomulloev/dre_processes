import type { ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  getRgsMonth, getRgsOverview, getRgsParked, type RgsParams,
  type RgsParked,
} from "../api/rgs";
import { Page } from "../components/layout/Layout";
import { PageHeader } from "../components/ui/Card";
import { ErrorNote, Loading } from "../components/ui/states";
import { KpiGrid, NormBar } from "../components/rgs/blocks";
import { TonePill } from "../components/rgs/chips";
import { GroupsPanel } from "../components/rgs/GroupsPanel";
import { ProductPicker } from "../components/rgs/ProductPicker";
import { RgsGate } from "../components/rgs/RgsGate";
import { SidePanel } from "../components/ui/SidePanel";
import { FilterPill } from "../components/vpc/FilterPill";
import { SectionCard, Seg } from "../components/vpc/insight";
import { useFetch } from "../hooks/useFetch";
import { formatDate } from "../lib/format";
import {
  CATEGORIES, TONE_LABEL, monthEnd, monthShort, monthTitle, rgsUrl,
} from "../lib/rgs";
import { formatPct, plural } from "../lib/vpc";
import type { RgsFunnelStage, RgsOverview, RgsSignal } from "../types/rgs";

type Cat = (typeof CATEGORIES)[number]["value"];

const OVERDUE = "overdue";

type By = "comment" | "manufacturer";

const BY_OPTIONS: readonly { value: By; label: string }[] = [
  { value: "comment", label: "По комментарию" },
  { value: "manufacturer", label: "По производителю" },
];

export default function RgsOverviewPage() {
  const code = (useParams().code ?? "").toUpperCase();
  return (
    <RgsGate code={code}>
      {(meta) => <Overview code={code} dataDate={meta.data_date ?? null} />}
    </RgsGate>
  );
}

function Overview({ code, dataDate }: { code: string; dataDate: string | null }) {
  const [search, setSearch] = useSearchParams();
  const cat = (search.get("cat") ?? "") as Cat;
  const year = search.get("year") ?? "";
  const tms = search.getAll("tm");
  const month = search.get("month");
  const parkedParam = search.get("parked");
  const parked: RgsParked | null =
    parkedParam === "stops" || parkedParam === "paused" ? parkedParam : null;
  const by: By = search.get("by") === "manufacturer"
    ? "manufacturer" : "comment";
  const signalKey = search.get("signal");
  const stageKey = search.get("stage");
  const params: RgsParams = {};
  if (cat) params.cat = cat;
  if (year) params.year = year;
  if (tms.length) params.tm = tms;

  const set = (patch: Record<string, string | string[] | null>) =>
    setSearch((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        next.delete(k);
        for (const item of Array.isArray(v) ? v : v ? [v] : []) {
          next.append(k, item);
        }
      }
      return next;
    });

  const data = useFetch(
    (signal) => getRgsOverview(code, params, signal),
    [code, cat, year, tms.join("|")],
    "Не удалось загрузить обзор",
  );
  const d = data.data;
  const signal = d?.signals.find((x) => x.key === signalKey) ?? null;
  const stage = d?.funnel.find((x) => x.key === stageKey) ?? null;

  return (
    <Page maxWidth={1240} dim={data.loading && !!data.data}>
      <PageHeader
        title="Как идёт регистрация"
        subtitle={`Данные трекера на ${formatDate(dataDate)}`}
      >
        <Seg
          label="Категория"
          options={CATEGORIES}
          value={cat}
          onChange={(v) => set({ cat: v || null })}
        />
      </PageHeader>
      <div className="-mt-2 flex flex-wrap items-center gap-1 rounded-full bg-surface/70 p-1 w-fit">
        <FilterPill
          label="Год задачи"
          value={year}
          options={d?.filters.years}
          onChange={(v) => set({ year: v })}
        />
        <ProductPicker
          options={d?.filters.products ?? []}
          value={tms}
          onChange={(next) => set({ tm: next })}
        />
      </div>
      {data.error && <ErrorNote>{data.error}</ErrorNote>}
      {!d && !data.error && <Loading className="py-16" />}
      {d && (
        <>
          <KpiGrid kpis={d.kpis} />
          <StageFunnel
            d={d}
            onPick={(key) => set({ stage: key })}
            onParked={(kind) => set({ parked: kind, month: null })}
          />
          <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-start gap-5 max-lg:grid-cols-1">
            <Signals d={d} onPick={(key) => set({ signal: key })} />
            <Funnel d={d} />
          </div>
          <Stages d={d} />
          <RuDue d={d} code={code} />
          <div className="grid grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-stretch gap-5 max-lg:grid-cols-1">
            <Months d={d} onPick={(m) => set({ month: m, parked: null, by: null })} />
            <Durations d={d} />
          </div>
        </>
      )}
      {month && (
        <MonthPanel
          code={code}
          month={month}
          params={params}
          onClose={() => set({ month: null })}
        />
      )}
      {stage && (
        <StagePanel
          code={code}
          stage={stage}
          onClose={() => set({ stage: null })}
        />
      )}
      {signal && (
        <SignalPanel
          code={code}
          signal={signal}
          onClose={() => set({ signal: null })}
        />
      )}
      {parked && (
        <ParkedPanel
          code={code}
          kind={parked}
          by={by}
          params={params}
          onBy={(v) => set({ by: v === "comment" ? null : v })}
          onClose={() => set({ parked: null, by: null })}
        />
      )}
    </Page>
  );
}

function days(n: number): string {
  return `${n} ${plural(n, "день", "дня", "дней")}`;
}

function Card({
  title, note, right, children, className,
}: {
  title: string;
  note?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={clsx(
        "anim-rise flex min-w-0 flex-col gap-5 rounded-card bg-surface px-6 py-6 max-md:px-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[19px] font-bold tracking-[-0.015em] text-fg">
            {title}
          </span>
          {note && (
            <span className="text-[13px] font-medium text-muted">{note}</span>
          )}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-2">
      {children}
    </span>
  );
}

const FUNNEL_FILL: Record<string, string> = {
  prep: "bg-accent-bar",
  submit: "bg-accent-bar",
  exp1: "bg-st-contract",
  exp2: "bg-st-contract",
  ru: "bg-st-result",
};

const FUNNEL_ROW = "-mx-2 grid grid-cols-[220px_minmax(0,1fr)_130px] items-center gap-4 px-2 py-0.5 max-md:grid-cols-[96px_minmax(0,1fr)_84px] max-md:gap-2";

function StageFunnel({
  d, onPick, onParked,
}: {
  d: RgsOverview;
  onPick: (key: string) => void;
  onParked: (kind: RgsParked) => void;
}) {
  const steps = d.funnel.map((f, i) => ({
    ...f,
    reached: d.funnel.slice(i).reduce((sum, x) => sum + x.count, 0),
  }));
  const total = d.in_work + d.stopped + d.paused;
  const top = Math.max(1, total);
  const parked: [RgsParked, number, string][] = [
    ["stops", d.stopped, "стоп"],
    ["paused", d.paused, "на паузе"],
  ];
  return (
    <SectionCard
      title="Воронка по этапам"
      note="в полосе — сколько проектов дошли до этапа · справа — сколько сейчас на нём, нажмите, чтобы увидеть список"
    >
      <div className="flex flex-col gap-1">
        <div className={FUNNEL_ROW}>
          <span className="flex min-w-0 flex-col text-[13px] leading-tight">
            <span className="font-semibold">Всего</span>
            <span className="text-xs text-faint">в работе + стоп + пауза</span>
          </span>
          <span className="flex h-[38px] items-center justify-center rounded-lg bg-rgs-ink text-[15px] font-semibold tabular-nums text-white">
            {total}
          </span>
          <span className="flex flex-col items-start leading-tight">
            {parked.map(([kind, count, label]) => (
              <button
                key={kind}
                type="button"
                disabled={!count}
                onClick={() => onParked(kind)}
                className="border-0 bg-transparent p-0 text-[13px] text-muted enabled:hover:text-accent disabled:cursor-default"
              >
                <b className="font-semibold tabular-nums">{count}</b> {label}
              </button>
            ))}
          </span>
        </div>
        {steps.map((s, i) => {
          const prev = steps[i - 1]?.reached;
          return (
            <button
              key={s.key}
              type="button"
              disabled={!s.count}
              onClick={() => onPick(s.key)}
              title={`${s.name}: дошли ${s.reached}, сейчас ${s.count}`}
              className={clsx(
                FUNNEL_ROW,
                "tr-soft rounded-lg border-0 bg-transparent text-left text-fg enabled:hover:bg-canvas disabled:cursor-default",
              )}
            >
              <span className="flex min-w-0 flex-col text-[13px] leading-tight">
                <span className="font-semibold">{s.name}</span>
                <span className="text-xs text-faint">{s.codes}</span>
              </span>
              <span className="flex h-[38px] justify-center">
                <span
                  className={clsx(
                    "flex h-full items-center justify-center rounded-lg text-[15px] font-semibold tabular-nums text-white",
                    FUNNEL_FILL[s.key],
                  )}
                  style={{ width: `${Math.max((s.reached / top) * 100, 12)}%` }}
                >
                  {s.reached}
                </span>
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[13px] text-muted">
                  <b className="text-base font-semibold tabular-nums text-fg">
                    {s.count}
                  </b>{" "}
                  сейчас
                </span>
                <span className="text-xs tabular-nums text-muted-2">
                  {i === 0
                    ? "все в работе"
                    : `${formatPct(prev ? (s.reached / prev) * 100 : null)} из пред.`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}

function StagePanel({
  code, stage, onClose,
}: {
  code: string;
  stage: RgsFunnelStage;
  onClose: () => void;
}) {
  return (
    <SidePanel
      onClose={onClose}
      eyebrow={`Сейчас на этапе · ${stage.count} ${plural(
        stage.count, "проект", "проекта", "проектов",
      )}`}
      title={stage.name}
      width={560}
      gap={12}
    >
      <div className="flex flex-col">
        {stage.items.map((r) => (
          <Link
            key={r.id}
            to={`${rgsUrl(code, "products")}?item=${r.id}`}
            className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-1 py-2.5 text-[13px] text-fg hover:bg-subtle hover:text-fg"
          >
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-semibold">{r.tm}</span>
              <span className="truncate text-[11px] text-faint">{r.sub}</span>
            </span>
            <span className="truncate text-muted">{r.manager ?? "—"}</span>
            <span className="flex flex-col items-end leading-tight tabular-nums">
              <span className="text-[11px] text-faint">план РУ</span>
              {r.plan ? formatDate(r.plan) : "нет плана"}
            </span>
          </Link>
        ))}
      </div>
    </SidePanel>
  );
}

function Signals({
  d, onPick,
}: {
  d: RgsOverview;
  onPick: (key: string) => void;
}) {
  return (
    <Card
      title="Сигналы"
      note="Шаг сделан, а следующего нет дольше порога"
      right={<Eyebrow>пороги S1–S7 в «Нормативах»</Eyebrow>}
    >
      {d.signals.length === 0 && (
        <span className="text-sm font-medium text-muted">
          Зависших проектов нет.
        </span>
      )}
      <div className="flex flex-col gap-2">
        {d.signals.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => onPick(s.key)}
            className="tr-soft grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border-0 bg-subtle px-4 py-3.5 text-left hover:bg-seg max-sm:grid-cols-[56px_minmax(0,1fr)]"
          >
            <span
              className={clsx(
                "flex h-14 flex-col items-center justify-center rounded-[14px] bg-surface leading-none",
                i < 2 ? "text-bad" : "text-fg",
              )}
            >
              <span className="text-2xl font-bold tabular-nums">{s.count}</span>
              <span className="mt-1 text-[10px] font-semibold text-muted-2">
                {plural(s.count, "проект", "проекта", "проектов")}
              </span>
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-[15px] font-semibold leading-snug text-fg">
                {s.title}
              </span>
              <span className="text-[13px] font-medium text-muted">
                {s.drugs_only && "только лекарства · "}
                порог {s.limit} дн. · нажмите, чтобы увидеть список
              </span>
            </span>
            <span className="flex flex-col items-end leading-tight max-sm:hidden">
              <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-bad">
                {days(s.max)}
              </span>
              <span className="text-[11px] font-medium text-muted-2">
                дольше всех
              </span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function SignalPanel({
  code, signal, onClose,
}: {
  code: string;
  signal: RgsSignal;
  onClose: () => void;
}) {
  return (
    <SidePanel
      onClose={onClose}
      eyebrow={`Сигнал · ${signal.count} ${plural(
        signal.count, "проект", "проекта", "проектов",
      )}`}
      title={signal.title}
      width={560}
      gap={12}
    >
      <div className="flex flex-col">
        {signal.items.map((r) => (
          <Link
            key={r.id}
            to={`${rgsUrl(code, "products")}?item=${r.id}`}
            className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-1 py-2.5 text-[13px] text-fg hover:bg-subtle hover:text-fg"
          >
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-semibold">{r.tm}</span>
              <span className="truncate text-[11px] text-faint">{r.sub}</span>
            </span>
            <span className="truncate text-muted">{r.manager ?? "—"}</span>
            <span className="font-semibold tabular-nums text-neg">
              {days(r.days)}
            </span>
          </Link>
        ))}
      </div>
    </SidePanel>
  );
}

function Stages({ d }: { d: RgsOverview }) {
  const max = Math.max(
    1, ...d.stages.flatMap((s) => [s.fact ?? 0, s.red ?? 0]),
  );
  return (
    <SectionCard
      title="Этапы против нормы"
      note="Среднее по завершённым этапам, дней · жёлтый — выше нормы · красный — выше нормы в 1,5 раза"
    >
      <div className="flex flex-col">
        {d.stages.map((s) => (
          <div
            key={s.key}
            className="grid grid-cols-[minmax(180px,2fr)_80px_minmax(160px,4fr)_56px_96px] items-center gap-4 border-t border-line py-2.5 text-[13px] max-md:grid-cols-[minmax(0,1fr)_56px_96px]"
          >
            <span className="flex flex-col leading-tight">
              <span className="font-semibold">{s.name}</span>
              <span className="text-xs text-faint">{s.codes}</span>
            </span>
            <span className="text-muted-2 max-md:hidden">
              норма {s.norm ?? "—"}
            </span>
            <span className="max-md:hidden">
              <NormBar fact={s.fact} norm={s.norm} max={max} tone={s.tone} />
            </span>
            <span className="text-right text-base font-semibold tabular-nums">
              {s.fact ?? "—"}
            </span>
            <span>
              <TonePill tone={s.tone}>
                {s.norm == null && s.fact != null ? "без нормы" : TONE_LABEL[s.tone]}
              </TonePill>
            </span>
          </div>
        ))}
      </div>
      {!d.split && (
        <span className="text-xs text-faint">
          В трекере нет дат dcz и dh: передача и подача отдельно не
          показываются.
        </span>
      )}
    </SectionCard>
  );
}

function RuDue({ d, code }: { d: RgsOverview; code: string }) {
  const passed = d.ru_due.filter((r) => r.tone === "red");
  const soon = d.ru_due.filter((r) => r.tone !== "red");
  return (
    <section className="anim-rise flex min-w-0 flex-col gap-5 rounded-card bg-rgs-ink px-6 py-6 text-white max-md:px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[19px] font-bold tracking-[-0.015em]">
          Срок РУ
        </span>
        <span className="text-[13px] font-medium text-white/70">
          план = «План получение РУ» из трекера
        </span>
      </div>
      <div className="grid grid-cols-2 gap-4 max-lg:grid-cols-1">
        <RuColumn
          code={code}
          rows={passed}
          title="План прошёл"
          note="РУ нет, плановая дата уже позади"
          empty="Просроченных РУ нет."
          accent="text-neg-on-ink"
          dot="bg-neg-on-ink"
        />
        <RuColumn
          code={code}
          rows={soon}
          title="Скоро срок"
          note={`до плана ${d.ru_warn} дн. и меньше`}
          empty="В ближайшие недели сроков нет."
          accent="text-cat-watch"
          dot="bg-cat-watch"
        />
      </div>
    </section>
  );
}

function RuColumn({
  code, rows, title, note, empty, accent, dot,
}: {
  code: string;
  rows: RgsOverview["ru_due"];
  title: string;
  note: string;
  empty: string;
  accent: string;
  dot: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[18px] bg-white/[0.06] px-[18px] pb-2 pt-[18px]">
      <div className="flex items-end justify-between gap-3 border-b border-ink-line pb-3">
        <span className="flex flex-col gap-1">
          <span className="flex items-center gap-2 text-base font-bold">
            <span className={clsx("size-[9px] rounded-full", dot)} />
            {title}
          </span>
          <span className="text-[12.5px] font-medium text-white/70">{note}</span>
        </span>
        <span
          className={clsx(
            "text-[44px] font-bold leading-[0.9] tracking-[-0.03em] tabular-nums",
            rows.length ? accent : "text-white/35",
          )}
        >
          {rows.length}
        </span>
      </div>
      {rows.length === 0 ? (
        <span className="py-3 text-[13px] font-medium text-white/70">{empty}</span>
      ) : (
        <div className="flex max-h-[340px] flex-col overflow-y-auto">
          {rows.map((r) => {
            const n = Math.abs(r.days ?? 0);
            return (
              <Link
                key={r.id}
                to={`${rgsUrl(code, "products")}?item=${r.id}`}
                className="tr-soft grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border-b border-white/[0.08] px-1 py-[11px] text-white last:border-b-0 hover:bg-white/[0.06] hover:text-white"
              >
                <span className="flex min-w-0 flex-col gap-0.5 leading-tight">
                  <span className="truncate text-sm font-bold">{r.tm}</span>
                  <span className="truncate text-xs text-white/60">
                    {[r.manager, r.sub].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-0.5 leading-tight">
                  <span className={clsx("text-sm font-bold tabular-nums", accent)}>
                    {r.tone === "red" ? "−" : ""}
                    {days(n)}
                  </span>
                  <span className="text-[11.5px] font-medium tabular-nums text-white/60">
                    план {formatDate(r.plan)}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Funnel({ d }: { d: RgsOverview }) {
  const max = Math.max(1, ...d.funnel.map((f) => f.count));
  const total = d.funnel.reduce((sum, f) => sum + f.count, 0);
  return (
    <Card
      title="Где сейчас проекты"
      note="По датам из трекера, не по колонке «статус»"
      right={<Eyebrow>{total} в работе</Eyebrow>}
    >
      <div className="flex flex-col">
        {d.funnel.map((f, i) => (
          <div
            key={f.key}
            className="relative grid grid-cols-[28px_minmax(0,1fr)_44px] items-center gap-3.5 py-2.5"
          >
            {i < d.funnel.length - 1 && (
              <span
                aria-hidden
                className="absolute bottom-[-10px] left-[13px] top-[38px] w-0.5 bg-line-strong"
              />
            )}
            <span
              className={clsx(
                "relative z-[1] flex size-7 items-center justify-center rounded-full text-xs font-bold",
                f.count ? "bg-accent-tint text-accent" : "bg-track text-faint",
              )}
            >
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-col gap-[7px]">
              <span className="text-sm font-semibold text-fg">
                {f.name}{" "}
                <span className="text-xs font-medium text-muted-2">{f.codes}</span>
              </span>
              <span className="block h-1.5 overflow-hidden rounded-full bg-track">
                <span
                  className="block h-full rounded-full bg-accent-bar"
                  style={{ width: `${(f.count / max) * 100}%` }}
                />
              </span>
            </span>
            <span
              className={clsx(
                "text-right text-[22px] font-bold tabular-nums",
                f.count ? "text-fg" : "text-faintest",
              )}
            >
              {f.count}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Durations({ d }: { d: RgsOverview }) {
  return (
    <Card title="Сколько длится каждый этап" note="Медиана, дней" className="gap-2">
      <div className="flex flex-col">
        {d.durations.map((t) => (
          <div
            key={t.key}
            className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-3.5 border-t border-line py-3.5 first:border-t-0"
          >
            <span className="text-[34px] font-bold leading-none tracking-[-0.03em] text-rgs-ink tabular-nums">
              {t.median ?? "—"}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-semibold text-fg">{t.label}</span>
              <span className="text-[12.5px] font-medium text-muted">
                среднее {t.mean ?? "—"} · позиций {t.count}
              </span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Months({
  d, onPick,
}: {
  d: RgsOverview;
  onPick: (month: string) => void;
}) {
  const items = d.months.items;
  const overdue = d.months.overdue;
  const max = Math.max(1, overdue, ...items.map((m) => m.count));
  return (
    <Card
      title="Когда получим РУ"
      note={
        <>
          По плановой дате РУ · без плана: {d.months.no_plan}
          {d.months.later > 0 && ` · позже: ${d.months.later}`}
        </>
      }
      right={
        <span className="flex gap-4 text-[12.5px] font-medium text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-bad" />
            просрочено
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-rgs-ink" />
            этот год
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-accent-bar" />
            дальше
          </span>
        </span>
      }
    >
      <div className="flex gap-2">
        <Bar
          count={overdue}
          max={max}
          title={`Уже просрочено: ${overdue}`}
          className="bg-bad"
          onClick={() => onPick(OVERDUE)}
          index={0}
          label={<span className="text-bad">уже<br />просрочено</span>}
          wide
        />
        <span aria-hidden className="mx-1 w-px shrink-0 bg-line-strong" />
        {items.map((m, i) => (
          <Bar
            key={m.month}
            count={m.count}
            max={max}
            title={`${monthTitle(m.month)}: ${m.count}`}
            className={m.this_year ? "bg-rgs-ink" : "bg-accent-bar"}
            onClick={() => onPick(m.month)}
            index={i + 1}
            label={
              <>
                {monthShort(m.month)}
                {(i === 0 || m.month.endsWith("-01")) && (
                  <><br />{m.month.slice(0, 4)}</>
                )}
              </>
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2.5">
        {d.months.totals.map((t) => (
          <span
            key={t.label}
            className="flex flex-col gap-0.5 rounded-[14px] bg-subtle px-3.5 py-2.5"
          >
            <b className="text-xl font-bold tabular-nums text-fg">{t.count} РУ</b>
            <span className="text-xs font-medium text-muted">
              {t.month ? `К концу ${monthEnd(t.month)}` : t.label}
            </span>
          </span>
        ))}
      </div>
      <span className="text-xs font-medium text-muted-2">
        План РУ = «План получение РУ» из трекера
      </span>
    </Card>
  );
}

function Bar({
  count, max, title, className, onClick, index, label, wide = false,
}: {
  count: number;
  max: number;
  title: string;
  className: string;
  onClick: () => void;
  index: number;
  label: ReactNode;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={!count}
      title={title}
      onClick={onClick}
      className={clsx(
        "group flex min-w-0 flex-col items-center gap-2 border-0 bg-transparent p-0 disabled:cursor-default",
        wide ? "flex-[1.3]" : "flex-1",
      )}
    >
      <span className="flex h-[190px] w-full flex-col items-center justify-end gap-2">
        <span
          className={clsx(
            "text-sm font-bold tabular-nums",
            count ? "text-fg" : "text-transparent",
          )}
        >
          {count}
        </span>
        <span
          className={clsx(
            "bar-y tr-soft w-full max-w-11 group-enabled:group-hover:opacity-80",
            count === 0 ? "rounded bg-track" : clsx("rounded-b rounded-t-[10px]", className),
          )}
          style={{
            height: count ? `${Math.max(6, (count / max) * 150)}px` : "4px",
            animationDelay: `${index * 25}ms`,
          }}
        />
      </span>
      <span className="min-h-[30px] text-center text-xs font-semibold leading-tight text-muted">
        {label}
      </span>
    </button>
  );
}

function MonthPanel({
  code, month, params, onClose,
}: {
  code: string;
  month: string;
  params: RgsParams;
  onClose: () => void;
}) {
  const data = useFetch(
    (signal) => getRgsMonth(code, month, params, signal),
    [code, month, JSON.stringify(params)],
    "Не удалось загрузить месяц",
  );
  const d = data.loading ? null : data.data;
  return (
    <GroupsPanel
      eyebrow={d
        ? `План РУ · ${d.count} ${plural(
          d.count, "позиция", "позиции", "позиций",
        )} · по производителю`
        : "План РУ"}
      title={month === OVERDUE ? "Уже просрочено" : monthTitle(month)}
      data={d}
      error={data.error}
      onClose={onClose}
      plans
    />
  );
}

function ParkedPanel({
  code, kind, by, params, onBy, onClose,
}: {
  code: string;
  kind: RgsParked;
  by: By;
  params: RgsParams;
  onBy: (by: By) => void;
  onClose: () => void;
}) {
  const data = useFetch(
    (signal) => getRgsParked(code, kind, { ...params, by }, signal),
    [code, kind, by, JSON.stringify(params)],
    "Не удалось загрузить список",
  );
  const d = data.loading ? null : data.data;
  const title = kind === "stops" ? "Остановлено" : "На паузе";
  return (
    <GroupsPanel
      eyebrow={by === "comment" ? "по комментарию" : "по производителю"}
      title={`${title}: ${d?.count ?? "…"}`}
      data={d}
      error={data.error}
      onClose={onClose}
      head={(
        <Seg
          label="Группировка"
          options={BY_OPTIONS}
          value={by}
          onChange={onBy}
        />
      )}
    />
  );
}

