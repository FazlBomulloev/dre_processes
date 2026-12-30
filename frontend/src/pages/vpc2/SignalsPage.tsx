import { useMemo, useState } from "react";
import { BellRing, MessageSquareText } from "lucide-react";
import { Page } from "../../components/layout/Layout";
import { PageHeader } from "../../components/ui/Card";
import { Legend } from "../../components/vpc/charts";
import { SectionCard, Seg } from "../../components/vpc/insight";
import { Bars } from "../../components/vpc2/Bars";
import { DataTable } from "../../components/vpc2/DataTable";
import { Kpis } from "../../components/vpc2/Kpis";
import {
  ActionButton, Chip, CommonFilters, CountLink, ExcelButton, Subtitle,
} from "../../components/vpc2/controls";
import { TextPanel } from "../../components/vpc2/panels";
import { StageLabel } from "../../components/vpc2/tags";
import { useStored } from "../../hooks/useStored";
import { type Column, useTable } from "../../hooks/useTable";
import { useExport, useKept, useVpc2 } from "../../hooks/useVpc2";
import { formatInt } from "../../lib/format";
import { fmtDay, isoDay, parseDay, todayDay } from "../../lib/vpc2/dates";
import {
  IN_WORK, ST, stageDate, stageName,
} from "../../lib/vpc2/model";
import { OC } from "../../lib/vpc2/offerColumns";
import {
  FRESH, MAX_EXPORT, OLD, type SignalFilter, matches, signalsSheet,
  signalsText,
} from "../../lib/vpc2/signals";
import type { Offer } from "../../lib/vpc2/types";
import {
  countBy, jumpTo, median, pct, ranked,
} from "../../lib/vpc2/util";

const REMINDER_KEY = "vpc2_reminded_v1";
const REMINDERS = [
  { value: "all", label: "Все" },
  { value: "week", label: "Не напоминали 7 дней" },
  { value: "never", label: "Ни разу" },
  { value: "yes", label: "Напоминали" },
] as const;
type Reminder = (typeof REMINDERS)[number]["value"];

interface StageRow {
  si: number;
  all: Offer[];
  stuck: Offer[];
}

export default function SignalsPage() {
  const { filtered, model, openCard, openPanel, notify } = useVpc2();
  const file = useExport();
  const [filter, setFilter] = useKept<SignalFilter>("signals", {});
  const [reminder, setReminder] = useKept<Reminder>("reminder", "all");
  const [marks, setMarks] = useStored<Record<string, string>>(REMINDER_KEY, {});
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const today = todayDay();

  const active = useMemo(
    () => filtered.filter((x) => x.kind === "active"), [filtered],
  );
  const stuck = useMemo(() => active.filter((x) => x.stuck), [active]);
  const list = useMemo(() => stuck.filter((x) => {
    if (!matches(x, filter)) return false;
    const day = parseDay(marks[x.no]);
    if (reminder === "never") return day == null;
    if (reminder === "yes") return day != null;
    return reminder === "all" || day == null || today - day >= 7;
  }), [stuck, filter, reminder, marks, today]);

  const columns = useMemo<Column<Offer>[]>(() => [
    OC.no, OC.tm, OC.gen, OC.form, OC.country, OC.maker, OC.category,
    OC.status, OC.statusDate, OC.days, OC.norm, OC.over, OC.holder,
    OC.comment, {
      id: "reminded",
      label: "Напомнили",
      value: (x) => marks[x.no] ?? "",
      cell: (x) => {
        const day = parseDay(marks[x.no]);
        if (day == null) return null;
        const ago = today - day;
        return (
          <span className="text-pos" data-tip={`Отмечено ${fmtDay(day)}`}>
            {ago ? `${ago} дн. назад` : "сегодня"}
          </span>
        );
      },
    },
  ], [marks, today]);
  const table = useTable(list, columns, { id: "over", dir: -1 });

  const pick = (next: SignalFilter) => {
    setFilter(next);
    jumpTo("signals-list");
  };
  const same = (next: SignalFilter) =>
    JSON.stringify(next) === JSON.stringify(filter);
  const count = (next: SignalFilter) =>
    stuck.filter((x) => matches(x, next)).length;
  const recent = (col: string) => filtered.filter((x) => {
    const day = stageDate(x, col);
    return day != null && model.built - day <= 90;
  }).length;
  const stopped = filtered.filter((x) => x.kind === "stopped");
  const silent = stopped.filter((x) => !x.cmt).length;
  const unknown = filtered.filter((x) => x.kind === "unknown").length;

  const card = (label: string, note: string, next: SignalFilter) => {
    const value = count(next);
    return {
      label, note, value,
      active: Object.keys(next).length > 0 && same(next),
      onClick: () => pick(next),
    };
  };

  const stages = IN_WORK
    .map((si): StageRow => {
      const all = active.filter((x) => x.si === si);
      return { si, all, stuck: all.filter((x) => x.stuck) };
    })
    .filter((s) => s.all.length);

  const holders = ranked(countBy(stuck, (x) => x.holder)).map(([id, value]) => {
    const own = stuck.filter((x) => x.holder === id);
    const old = own.filter((x) => x.over! > OLD).length;
    return {
      id, value, label: id,
      note: old ? `${old} давно` : undefined,
      color: "var(--color-cat-stop)",
      tip: [
        id, `Застряло: ${value}`,
        `Новых за ${FRESH} дней: ${own.filter((x) => x.over! <= FRESH).length}`,
        `Больше ${OLD} дней сверх нормы: ${old}`,
        `Медиана сверх нормы: ${median(own.map((x) => x.over!))} дн.`,
      ].join("\n"),
    };
  });

  const target = () => {
    const rows = selected.size
      ? model.offers.filter((x) => selected.has(x.id))
      : table.visible;
    return {
      rows: rows.slice(0, MAX_EXPORT),
      note: `${selected.size ? "выбранные" : "строки на экране"}`
        + (rows.length > MAX_EXPORT ? `, первые ${MAX_EXPORT}` : ""),
    };
  };
  const toggle = (rows: Offer[], on: boolean) => {
    const next = new Set(selected);
    rows.forEach((x) => (on ? next.add(x.id) : next.delete(x.id)));
    setSelected(next);
  };
  const remind = () => {
    const day = isoDay(today);
    const chosen = model.offers.filter((x) => selected.has(x.id));
    setMarks({
      ...marks, ...Object.fromEntries(chosen.map((x) => [x.no, day])),
    });
    notify(`Отмечено «напомнили»: ${chosen.length}`);
    setSelected(new Set());
  };
  const showText = () => {
    const { rows, note } = target();
    openPanel({
      title: "Текст для Telegram или почты",
      width: 720,
      body: (
        <TextPanel
          note={`${rows.length} поз. (${note}), сгруппировано по ответственному и аналитику. Можно отредактировать.`}
          text={signalsText(rows, model.built)}
        />
      ),
    });
  };

  const whole = table.visible.length > 0
    && table.visible.every((x) => selected.has(x.id));
  const chips = [
    filter.si !== undefined && ["si", stageName(filter.si)],
    filter.resp && ["resp", `Мяч у ${filter.resp}`],
    filter.holder && ["holder", filter.holder],
    filter.age && ["age", filter.age === "new"
      ? `Новые за ${FRESH} дней` : `Больше ${OLD} дней сверх нормы`],
  ].filter(Boolean) as [keyof SignalFilter, string][];

  return (
    <Page maxWidth={1440}>
      <PageHeader title="Сигналы" subtitle={<Subtitle count={filtered.length} />} />
      <CommonFilters />
      <Kpis
        items={[
          {
            label: "В работе", value: active.length,
            note: `из ${formatInt(filtered.length)} позиций`,
          },
          {
            ...card(
              "Застряло сверх нормы",
              `${pct(stuck.length, active.length)} от позиций в работе`, {},
            ),
            tone: stuck.length ? "bad" : undefined,
            tip: "Позиция стоит на этапе дольше нормы: "
              + IN_WORK.map((si) => `${ST[si].key} ${ST[si].norm}`).join(", ")
              + " дней.",
          },
          card("Мяч у БДМ", "ждём завод или БДМ", { resp: "БДМ" }),
          card("Мяч у КПГ", "ждём решение КПГ", { resp: "КПГ" }),
        ]}
      />
      <Kpis
        look="card"
        items={[
          card(
            "Новые застрявшие", `перешли норму за ${FRESH} дней`,
            { age: "new" },
          ),
          card(
            "Давно стоят", `больше ${OLD} дней сверх нормы`,
            { age: "old" },
          ),
          {
            label: "Регистраций / заявок",
            value: `${formatInt(recent("8Р"))} / ${formatInt(recent("9Зя"))}`,
            note: "за последние 90 дней",
          },
          {
            label: "Остановок за 30 дней",
            value: stopped.filter((x) => x.days != null && x.days <= 30).length,
            note: silent
              ? `без комментария за всё время: ${formatInt(silent)}` : undefined,
          },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] gap-5 max-lg:grid-cols-1">
        <SectionCard
          title="Где застряло"
          note={unknown
            ? `Не распознан статус у ${formatInt(unknown)} поз.`
            : "По этапам, дни в медиане"}
        >
          <StageTable stages={stages} onPick={pick} />
        </SectionCard>
        <SectionCard title="У кого мяч" note="Застрявшие позиции по ответственным">
          <div className="max-h-[360px] overflow-y-auto">
            <Bars
              items={holders}
              selected={filter.holder}
              onPick={(item) => pick({ holder: item.id })}
            />
          </div>
        </SectionCard>
      </div>
      <div id="signals-list" className="scroll-mt-4">
        <SectionCard
          title="Застрявшие позиции"
          note={`${formatInt(list.length)} поз., сначала самые просроченные`}
          right={(
            <Seg
              label="Напоминания"
              options={REMINDERS}
              value={reminder}
              onChange={setReminder}
            />
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            {chips.map(([key, label]) => (
              <Chip
                key={key}
                onRemove={() => setFilter({ ...filter, [key]: undefined })}
              >
                {label}
              </Chip>
            ))}
            <span className="ml-auto text-[13px] text-muted-2">
              Выбрано: {formatInt(selected.size)}
            </span>
            {selected.size > 0 && (
              <ActionButton onClick={() => setSelected(new Set())}>
                Снять выбор
              </ActionButton>
            )}
            <ActionButton
              icon={<BellRing size={14} />}
              disabled={!selected.size}
              onClick={remind}
              tip="Поставить выбранным отметку «напомнили» сегодняшним днём. Отметки хранятся в этом браузере."
            >
              Напомнили
            </ActionButton>
            <ActionButton
              icon={<MessageSquareText size={14} />}
              disabled={!list.length && !selected.size}
              onClick={showText}
            >
              Текст для Telegram
            </ActionButton>
            {file.allowed && (
              <ExcelButton
                disabled={!list.length && !selected.size}
                tip={`Выбранные строки, а если ничего не выбрано, страница на экране. Не больше ${MAX_EXPORT}.`}
                onClick={() => {
                  const { rows } = target();
                  file.excel("застрявшие", [signalsSheet(rows)], rows.length);
                }}
              />
            )}
          </div>
          <DataTable
            table={table}
            rowKey={(x) => x.id}
            onRow={openCard}
            selected={(x) => selected.has(x.id)}
            leadHead={(
              <input
                type="checkbox"
                aria-label="Выбрать страницу"
                className="size-4 accent-fg"
                checked={whole}
                onChange={(e) => toggle(table.visible, e.target.checked)}
              />
            )}
            lead={(x) => (
              <input
                type="checkbox"
                aria-label={`Выбрать № ${x.no}`}
                className="size-4 accent-fg"
                checked={selected.has(x.id)}
                onChange={(e) => toggle([x], e.target.checked)}
              />
            )}
          />
        </SectionCard>
      </div>
    </Page>
  );
}

function StageTable({
  stages, onPick,
}: {
  stages: StageRow[];
  onPick: (filter: SignalFilter) => void;
}) {
  const top = Math.max(1, ...stages.map((s) => s.all.length));
  const all = stages.flatMap((s) => s.all);
  const stuck = stages.flatMap((s) => s.stuck);
  const owned = (rows: Offer[], resp: string) =>
    rows.filter((x) => x.resp === resp).length;
  const row = "grid grid-cols-[188px_minmax(90px,1fr)_88px_40px_40px_40px_88px] items-center gap-3";
  const number = "text-right text-sm tabular-nums";
  return (
    <div className="overflow-x-auto">
      <div className="flex min-w-[660px] flex-col gap-1.5">
        <div className={`${row} text-xs text-muted-2`}>
          <span>Этап</span>
          <span className="flex gap-3">
            <Legend color="var(--color-bad)" label="застряло" />
            <Legend color="var(--color-accent-soft)" label="в норме" />
          </span>
          {["Застряло", "Доля", "БДМ", "КПГ", "Дней / норма"].map((h) => (
            <span key={h} className="whitespace-nowrap text-right">{h}</span>
          ))}
        </div>
        {stages.map((s) => (
          <div key={s.si} className={`${row} py-0.5`}>
            <StageLabel si={s.si} />
            <button
              type="button"
              aria-label={`Застряло на «${stageName(s.si)}»: ${s.stuck.length} из ${s.all.length}`}
              data-tip={`${stageName(s.si)}: застряло ${s.stuck.length} из ${s.all.length}`}
              onClick={() => onPick({ si: s.si })}
              className="h-[22px] overflow-hidden rounded-md border-0 bg-canvas p-0 hover:brightness-95"
            >
              <span
                className="flex h-full overflow-hidden rounded-md bg-accent-soft"
                style={{ width: `${(s.all.length / top) * 100}%` }}
              >
                <span
                  className="h-full bg-bad"
                  style={{
                    width: `${(s.stuck.length / s.all.length) * 100}%`,
                  }}
                />
              </span>
            </button>
            <span className="whitespace-nowrap text-right text-sm tabular-nums">
              <b className="font-semibold">{formatInt(s.stuck.length)}</b>
              <span className="text-xs text-muted-2">
                {" / "}{formatInt(s.all.length)}
              </span>
            </span>
            <span className={`${number} text-muted-2`}>
              {pct(s.stuck.length, s.all.length)}
            </span>
            {["БДМ", "КПГ"].map((resp) => (
              <span key={resp} className={number}>
                <CountLink
                  value={owned(s.stuck, resp)}
                  onClick={() => onPick({ si: s.si, resp })}
                />
              </span>
            ))}
            <span className="whitespace-nowrap text-right text-sm tabular-nums">
              <b className="font-semibold">
                {median(s.all.flatMap((x) => (x.days == null ? [] : [x.days])))
                  ?? "—"}
              </b>
              <span className="text-xs text-muted-2"> / {ST[s.si].norm}</span>
            </span>
          </div>
        ))}
        <div className={`${row} mt-1.5 border-t border-line pt-3 text-sm font-semibold tabular-nums`}>
          <span>Итого</span>
          <span />
          <span className="whitespace-nowrap text-right">
            {formatInt(stuck.length)}
            <span className="text-xs font-normal text-muted-2">
              {" / "}{formatInt(all.length)}
            </span>
          </span>
          <span className="text-right">{pct(stuck.length, all.length)}</span>
          <span className="text-right">{formatInt(owned(stuck, "БДМ"))}</span>
          <span className="text-right">{formatInt(owned(stuck, "КПГ"))}</span>
          <span />
        </div>
      </div>
    </div>
  );
}
