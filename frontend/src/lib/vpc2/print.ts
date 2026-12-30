import { fmtDay } from "./dates";

const CSS = `@page{size:A4 landscape;margin:12mm}
body{font:11px/1.35 Onest,"Segoe UI",Arial,sans-serif;color:#16181d;margin:0}
h1{font-size:16px;margin:0 0 2px}p{color:#5d616a;margin:0 0 10px}
table{border-collapse:collapse;width:100%}thead{display:table-header-group}
th{background:#f4f4f1;text-align:left;font-weight:600}
th,td{border:1px solid #e3e3df;padding:4px 6px;vertical-align:top}
tr{page-break-inside:avoid}td.w{min-width:260px;white-space:pre-wrap}`;

export function printTable(
  title: string, built: number, head: string[], rows: string[][],
  wide: ReadonlySet<number>,
) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const el = (tag: string, text = "", parent: Node = doc.body) => {
    const node = doc.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  };
  el("style", CSS, doc.head);
  el("h1", title);
  el("p", `${rows.length} строк, данные на ${fmtDay(built)}`);
  const table = el("table");
  const top = el("tr", "", el("thead", "", table));
  head.forEach((h) => el("th", h, top));
  const body = el("tbody", "", table);
  rows.forEach((row) => {
    const line = el("tr", "", body);
    row.forEach((v, i) => {
      el("td", v, line).className = wide.has(i) ? "w" : "";
    });
  });

  const pageTitle = document.title;
  document.title = title;
  const view = frame.contentWindow!;
  view.addEventListener("afterprint", () => {
    document.title = pageTitle;
    frame.remove();
  });
  view.focus();
  view.print();
}
