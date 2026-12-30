import type { ReactNode } from "react";
import clsx from "clsx";
import { formatInt } from "../../lib/format";
import { TipQ } from "../ui/Tip";

export interface KpiItem {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tip?: string;
  tone?: "bad" | "good";
  onClick?: () => void;
  active?: boolean;
}

type Look = "hero" | "card" | "inner";

const LOOKS = {
  hero: {
    grid: "rounded-hero bg-ink p-2",
    item: "rounded-2xl border-transparent px-5 py-4",
    active: "bg-ink-glass",
    hover: "hover:bg-ink-glass",
    label: "text-ink-fg-2",
    value: "text-[38px] tracking-[-0.03em]",
    plain: "text-white",
    note: "text-[13px] text-ink-fg-2",
    good: "text-[13px] text-pos-on-ink",
    bad: "text-neg-on-ink",
  },
  card: {
    grid: "gap-3",
    item: "rounded-card border-transparent bg-surface px-[22px] py-5",
    active: "border-fg",
    hover: "hover:border-line-strong",
    label: "text-muted-2",
    value: "text-[32px] tracking-[-0.02em]",
    plain: "",
    note: "text-xs text-muted-2",
    good: "text-xs text-pos",
    bad: "text-bad",
  },
  inner: {
    grid: "gap-2.5",
    item: "rounded-2xl border-transparent bg-subtle px-4 py-3.5",
    active: "border-fg",
    hover: "hover:border-line-strong",
    label: "text-muted-2",
    value: "text-[26px] tracking-[-0.02em]",
    plain: "",
    note: "text-xs text-muted-2",
    good: "text-xs text-pos",
    bad: "text-bad",
  },
} as const;

export function Kpis({
  items, cols = 4, look = "hero",
}: {
  items: KpiItem[];
  cols?: 3 | 4 | 5 | 6;
  look?: Look;
}) {
  const css = LOOKS[look];
  return (
    <div
      className={clsx(
        "grid max-lg:grid-cols-2", css.grid,
        cols === 3 && "grid-cols-3",
        cols === 4 && "grid-cols-4",
        cols === 5 && "grid-cols-5",
        cols === 6 && "grid-cols-6",
      )}
    >
      {items.map((k, i) => (
        <div
          key={k.label}
          className={clsx(
            "tr-soft relative flex min-w-0 flex-col gap-2 border max-md:px-3.5",
            css.item, k.active && css.active, k.onClick && css.hover,
            look === "hero" && (i + 1) % cols > 0 && i < items.length - 1
              && "lg:after:absolute lg:after:inset-y-0 lg:after:-right-px lg:after:w-px lg:after:bg-ink-line",
          )}
        >
          <span
            className={clsx(
              "flex items-start gap-1 text-[13px] leading-snug", css.label,
            )}
          >
            {k.onClick ? (
              <button
                type="button"
                aria-pressed={k.active}
                onClick={k.onClick}
                className="border-0 bg-transparent p-0 text-left text-inherit after:absolute after:inset-0 after:rounded-2xl"
              >
                {k.label}
              </button>
            ) : k.label}
            {k.tip && (
              <span className="relative z-[1]">
                <TipQ text={k.tip} dark={look === "hero"} />
              </span>
            )}
          </span>
          <span
            className={clsx(
              "font-semibold leading-none tabular-nums",
              css.value, k.tone === "bad" ? css.bad : css.plain,
            )}
          >
            {typeof k.value === "number" ? formatInt(k.value) : k.value}
          </span>
          {k.note && (
            <span
              className={clsx(
                "leading-snug", k.tone === "good" ? css.good : css.note,
              )}
            >
              {k.note}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
