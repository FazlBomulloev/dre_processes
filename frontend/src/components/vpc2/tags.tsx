import clsx from "clsx";
import {
  ST, commentTip, holderText, stageName, stageTint, statusText,
} from "../../lib/vpc2/model";
import { fmtDay } from "../../lib/vpc2/dates";
import type { Offer } from "../../lib/vpc2/types";
import { short } from "../../lib/vpc2/util";
import { STATE_COLORS } from "../../lib/vpc";

export function StatusTag({ offer }: { offer: Offer }) {
  return (
    <span
      data-tip={statusText(offer)}
      className="inline-flex w-max items-center gap-1.5 rounded-full border border-line-strong py-px pl-[7px] pr-[9px] text-xs font-semibold text-fg-2"
    >
      <span
        className="size-[7px] rounded-full"
        style={{ background: STATE_COLORS[offer.state] }}
      />
      {offer.raw || "—"}
    </span>
  );
}

export function StageLabel({
  si, short = false,
}: {
  si: number;
  short?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-[13px]">
      <span
        className={clsx(
          "rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold",
          stageTint(si),
        )}
      >
        {ST[si].key}
      </span>
      <span className={clsx("truncate", short && "max-md:hidden")}>
        {ST[si].name}
      </span>
    </span>
  );
}

export function CategoryTag({ value }: { value: string }) {
  if (value === "—") return <span className="text-faint">—</span>;
  return (
    <span
      className={clsx(
        "whitespace-nowrap rounded-[5px] px-1.5 py-0.5 text-[11px] font-semibold",
        value === "НПП" ? "bg-pos-tint text-pos"
          : value === "НПП-" ? "bg-warn-tint text-warn-ink"
            : "bg-subtle text-muted",
      )}
    >
      {value}
    </span>
  );
}

export function OfferChip({
  offer, label, marked = false, tip, onOpen,
}: {
  offer: Offer;
  label?: string;
  marked?: boolean;
  tip?: string;
  onOpen: (offer: Offer) => void;
}) {
  return (
    <button
      type="button"
      data-tip={tip ?? [
        `${offer.country}: ${offer.raw}, ${statusText(offer)}`,
        offer.maker, short(offer.cmt, 260),
      ].filter(Boolean).join("\n")}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(offer);
      }}
      className={clsx(
        "tr-soft inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11.5px] font-medium text-fg-2 hover:border-faint",
        marked ? "border-fg bg-white" : "border-transparent bg-subtle",
      )}
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ background: STATE_COLORS[offer.state] }}
      />
      {label ?? offer.country}
      <span className="font-semibold">{offer.raw}</span>
    </button>
  );
}

export function OverDays({ offer }: { offer: Offer }) {
  if (offer.over == null || offer.over <= 0) return null;
  return (
    <span
      className="font-semibold text-bad"
      data-tip={`Норма этапа «${stageName(offer.si)}»: ${ST[offer.si].norm} дн.`}
    >
      +{offer.over}
    </span>
  );
}

export function CommentMark({ offer }: { offer: Offer }) {
  if (!offer.cmt) return <span className="text-faint">—</span>;
  return (
    <span className="tip-u whitespace-nowrap" data-tip={commentTip(offer)}>
      {offer.cmtd == null ? "есть" : fmtDay(offer.cmtd)}
    </span>
  );
}

export function Holder({ offer }: { offer: Offer }) {
  return <span className="whitespace-nowrap">{holderText(offer)}</span>;
}
