import type { ReactNode } from "react";
import clsx from "clsx";

export interface MiniColumn {
  id: string;
  label: ReactNode;
  num?: boolean;
  tip?: string;
  edge?: boolean;
  width?: number;
}

export interface MiniRow {
  id: string;
  cells?: ReactNode[];
  section?: ReactNode;
  tone?: "total" | "accent";
}

export function MiniTable({
  columns, rows,
}: {
  columns: MiniColumn[];
  rows: MiniRow[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr className="text-xs text-muted">
            {columns.map((c) => (
              <th
                key={c.id}
                style={{ minWidth: c.width }}
                className={clsx(
                  "whitespace-nowrap border-b border-line-strong px-2.5 py-2 font-medium",
                  c.num ? "text-right" : "text-left", c.edge && "border-l",
                )}
              >
                {c.tip
                  ? <span className="tip-u" data-tip={c.tip}>{c.label}</span>
                  : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (r.section ? (
            <tr key={r.id}>
              <th
                scope="colgroup"
                colSpan={columns.length}
                className="px-2.5 pb-1.5 pt-5 text-left text-xs font-semibold text-muted"
              >
                {r.section}
              </th>
            </tr>
          ) : (
            <tr
              key={r.id}
              className={clsx(
                "tr-soft",
                r.tone !== "accent" && "hover:bg-sidebar",
                r.tone === "total" && "font-semibold",
                r.tone === "accent" && "bg-accent-tint",
              )}
            >
              {r.cells?.map((cell, i) => (
                <td
                  key={columns[i].id}
                  className={clsx(
                    "border-b border-line px-2.5 py-2.5",
                    columns[i].num && "text-right tabular-nums",
                    columns[i].edge && "border-l border-l-line-strong",
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

export function Share({
  value, total, color = "var(--color-accent-bar)", large = false,
}: {
  value: number;
  total: number;
  color?: string;
  large?: boolean;
}) {
  const width = total ? Math.min(100, (value / total) * 100) : 0;
  return (
    <span
      className={clsx(
        "block min-w-20 overflow-hidden",
        large ? "h-[22px] rounded-md bg-canvas" : "h-2 rounded-full bg-track",
      )}
    >
      <span
        className={clsx("block h-full", large ? "rounded-md" : "rounded-full")}
        style={{ width: `${width}%`, background: color }}
      />
    </span>
  );
}
