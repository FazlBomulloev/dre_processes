import { useEffect, useRef } from "react";
import clsx from "clsx";

const EDGE = 12;
const GAP = 8;

export function TipQ({ text, dark = false }: { text: string; dark?: boolean }) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`Подсказка: ${text}`}
      data-tip={text}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={clsx("tip-q", dark && "tip-q-dark")}
    >
      ?
    </span>
  );
}

function tipOf(e: Event): HTMLElement | null {
  return e.target instanceof Element
    ? e.target.closest<HTMLElement>("[data-tip]")
    : null;
}

export function TipLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let current: HTMLElement | null = null;
    const hide = () => {
      current = null;
      box.classList.remove("on");
    };
    const show = (el: HTMLElement) => {
      current = el;
      box.textContent = el.dataset.tip ?? "";
      box.style.left = "0px";
      box.style.top = "0px";
      const tip = box.getBoundingClientRect();
      const zoom = tip.width / box.offsetWidth || 1;
      const at = el.getBoundingClientRect();
      const left = Math.max(EDGE, Math.min(
        at.left + at.width / 2 - tip.width / 2,
        window.innerWidth - tip.width - EDGE,
      ));
      const above = at.top - tip.height - GAP;
      const top = above < GAP ? at.bottom + GAP : above;
      box.style.left = `${left / zoom}px`;
      box.style.top = `${top / zoom}px`;
      box.classList.add("on");
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = tipOf(e);
      if (!el) hide();
      else if (el !== current) show(el);
    };
    const onFocus = (e: FocusEvent) => {
      const el = tipOf(e);
      if (el?.matches(":focus-visible")) show(el);
    };
    const onClick = (e: MouseEvent) => {
      const el = tipOf(e);
      if (el?.classList.contains("tip-q")) show(el);
      else hide();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    const root = document.documentElement;
    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", hide, true);
    root.addEventListener("pointerleave", hide);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", hide, true);
      root.removeEventListener("pointerleave", hide);
    };
  }, []);
  return <div ref={ref} role="tooltip" className="tip-layer" />;
}
