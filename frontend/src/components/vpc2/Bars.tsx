import type { ReactNode } from "react";
import clsx from "clsx";
import { formatInt } from "../../lib/format";

export interface BarItem {
  id: string;
  label: ReactNode;
  value: number;
  note?: string;
  tip?: string;
  color?: string;
}

export function Bars({
  items, onPick, selected,
}: {
  items: BarItem[];
  onPick?: (item: BarItem) => void;
  selected?: string | null;
}) {
  if (!items.length) {
    return <span className="py-6 text-center text-sm text-faint">Нет данных</span>;
  }
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item) => {
        const Tag = onPick ? "button" : "div";
        return (
          <Tag
            key={item.id}
            {...(onPick
              ? { type: "button" as const, onClick: () => onPick(item) }
              : {})}
            data-tip={item.tip}
            className={clsx(
              "tr-soft -mx-2 flex flex-col gap-1.5 rounded-lg border-0 px-2 py-1 text-left",
              selected === item.id ? "bg-accent-tint" : "bg-transparent",
              onPick && "hover:bg-canvas",
            )}
          >
            <span className="flex justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{item.label}</span>
              <span className="whitespace-nowrap tabular-nums">
                <b className="font-semibold">{formatInt(item.value)}</b>
                {item.note && (
                  <span className="text-xs text-muted-2"> {item.note}</span>
                )}
              </span>
            </span>
            <span className="h-2.5 rounded-full bg-track">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(item.value / top) * 100}%`,
                  background: item.color ?? "var(--color-accent-bar)",
                }}
              />
            </span>
          </Tag>
        );
      })}
    </div>
  );
}
