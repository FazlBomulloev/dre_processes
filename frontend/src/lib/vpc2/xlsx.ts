export type CellValue = string | number | null | undefined;
export type CellStyle =
  | "plain" | "head" | "wrap" | "title" | "note" | "group" | "sub"
  | "cell" | "bold" | "center" | "work" | "contract" | "result"
  | "stop" | "unknown";
export type Cell = CellValue | { v: CellValue; s: CellStyle };

export interface Sheet {
  name: string;
  rows: Cell[][];
  widths: number[];
  headRow?: number;
  freeze?: { cols: number; rows: number };
  merges?: string[];
  heights?: Record<number, number>;
  landscape?: boolean;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml";
const LIMIT = 32_000;

const STYLE_ORDER: CellStyle[] = [
  "plain", "head", "wrap", "title", "note", "group", "sub", "cell", "bold",
  "center", "work", "contract", "result", "stop", "unknown",
];
const STYLE_ID = new Map(STYLE_ORDER.map((s, i) => [s, i]));

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function record(size: number, fields: [number, number, 2 | 4][]) {
  const view = new DataView(new ArrayBuffer(size));
  for (const [at, value, bytes] of fields) {
    if (bytes === 4) view.setUint32(at, value, true);
    else view.setUint16(at, value, true);
  }
  return new Uint8Array(view.buffer);
}

function zip(files: [string, string][]): Blob {
  const encoder = new TextEncoder();
  const body: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const size = data.length;
    body.push(record(30, [
      [0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [14, crc, 4],
      [18, size, 4], [22, size, 4], [26, name.length, 2],
    ]), name, data);
    central.push(record(46, [
      [0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2],
      [16, crc, 4], [20, size, 4], [24, size, 4], [28, name.length, 2],
      [42, offset, 4],
    ]), name);
    offset += 30 + name.length + size;
  }
  const length = central.reduce((a, part) => a + part.length, 0);
  const end = record(22, [
    [0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2],
    [12, length, 4], [16, offset, 4],
  ]);
  return new Blob([...body, ...central, end], { type: `${MIME}.sheet` });
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
};

function xml(value: unknown): string {
  return [...String(value)]
    .filter((c) => c >= " " || c === "\n" || c === "\t")
    .join("")
    .slice(0, LIMIT)
    .replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export function columnName(index: number): string {
  let out = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  }
  return out;
}

function cellXml(cell: Cell, row: number, col: number): string {
  const styled = cell !== null && typeof cell === "object";
  const value = styled ? cell.v : cell;
  const id = styled ? STYLE_ID.get(cell.s)! : 0;
  const ref = `${columnName(col)}${row}`;
  const style = id ? ` s="${id}"` : "";
  if (value == null || value === "") {
    return id ? `<c r="${ref}"${style}/>` : "";
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<c r="${ref}"${style}><v>${value}</v></c>`;
  }
  return `<c r="${ref}"${style} t="inlineStr"><is>`
    + `<t xml:space="preserve">${xml(value)}</t></is></c>`;
}

function worksheet(sheet: Sheet): string {
  const head = sheet.headRow ?? 1;
  const { cols, rows } = sheet.freeze ?? { cols: 0, rows: head };
  const width = Math.max(...sheet.rows.map((r) => r.length));
  const pane = `<pane${cols ? ` xSplit="${cols}"` : ""} ySplit="${rows}" `
    + `topLeftCell="${columnName(cols)}${rows + 1}" `
    + `activePane="${cols ? "bottomRight" : "bottomLeft"}" state="frozen"/>`;
  const widths = sheet.widths.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`);
  const body = sheet.rows.map((cells, i) => {
    const height = sheet.heights?.[i + 1];
    const attrs = height ? ` ht="${height}" customHeight="1"` : "";
    return `<row r="${i + 1}"${attrs}>`
      + `${cells.map((c, j) => cellXml(c, i + 1, j)).join("")}</row>`;
  });
  const merges = sheet.merges ?? [];
  return [
    HEAD, `<worksheet xmlns="${MAIN}">`,
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>`,
    `<cols>${widths.join("")}</cols><sheetData>${body.join("")}</sheetData>`,
    sheet.rows.length > head
      ? `<autoFilter ref="A${head}:${columnName(width - 1)}`
        + `${sheet.rows.length}"/>`
      : "",
    merges.length
      ? `<mergeCells count="${merges.length}">`
        + `${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "",
    `<pageSetup orientation="${sheet.landscape ? "landscape" : "portrait"}" `,
    'paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>',
  ].join("");
}

const font = (bold: boolean, size = 10) =>
  `<font>${bold ? "<b/>" : ""}<sz val="${size}"/>`;
const NAME = '<name val="Calibri"/></font>';
const color = (rgb: string) => `<color rgb="FF${rgb}"/>`;
const fill = (rgb: string) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/>`
  + "</patternFill></fill>";
const side = (tag: string, style: string, rgb: string) =>
  `<${tag} style="${style}">${color(rgb)}</${tag}>`;
const border = (left: string) =>
  `<border>${left}${side("right", "thin", "E3E3DF")}`
  + `${side("top", "thin", "E3E3DF")}${side("bottom", "thin", "E3E3DF")}`
  + "<diagonal/></border>";

const FONTS = [
  font(false) + NAME,
  font(true) + NAME,
  font(true, 14) + NAME,
  font(true) + color("1A7F37") + NAME,
  font(false, 9) + color("5D616A") + NAME,
];
const FILLS = [
  '<fill><patternFill patternType="none"/></fill>',
  '<fill><patternFill patternType="gray125"/></fill>',
  fill("EBEBE7"), fill("E3F3E7"), fill("E6EAFB"), fill("DDF1F4"),
];
const BORDERS = [
  "<border/>",
  border(side("left", "thin", "E3E3DF")),
  border(side("left", "medium", "5D616A")),
];

const xf = (f: number, bg: number, b: number, align = "") =>
  `<xf numFmtId="0" fontId="${f}" fillId="${bg}" borderId="${b}" xfId="0" `
  + 'applyFont="1" applyFill="1" applyBorder="1"'
  + (align ? ` applyAlignment="1"><alignment ${align}/></xf>` : "/>");
const CENTER = 'horizontal="center" vertical="center"';
const STYLES: Record<CellStyle, string> = {
  plain: xf(0, 0, 0),
  head: xf(1, 2, 1, 'vertical="center" wrapText="1"'),
  wrap: xf(0, 0, 0, 'vertical="top" wrapText="1"'),
  title: xf(2, 0, 0),
  note: xf(4, 0, 0),
  group: xf(1, 2, 2, CENTER),
  sub: xf(1, 2, 1, CENTER),
  cell: xf(0, 0, 1),
  bold: xf(1, 0, 1),
  center: xf(0, 0, 1, CENTER),
  work: xf(0, 4, 2, CENTER),
  contract: xf(0, 5, 2, CENTER),
  result: xf(3, 3, 2, CENTER),
  stop: xf(0, 0, 2, CENTER),
  unknown: xf(0, 0, 2, CENTER),
};

function stylesheet(): string {
  const list = (tag: string, items: string[]) =>
    `<${tag} count="${items.length}">${items.join("")}</${tag}>`;
  return [
    HEAD, `<styleSheet xmlns="${MAIN}">`,
    list("fonts", FONTS), list("fills", FILLS), list("borders", BORDERS),
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" ',
    'borderId="0"/></cellStyleXfs>',
    list("cellXfs", STYLE_ORDER.map((s) => STYLES[s])),
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" ',
    'builtinId="0"/></cellStyles></styleSheet>',
  ].join("");
}

export function workbook(sheets: Sheet[]): Blob {
  const part = (i: number) => `worksheets/sheet${i + 1}.xml`;
  const names = sheets.map((s) =>
    xml(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31)));
  const override = (path: string, type: string) =>
    `<Override PartName="/xl/${path}" ContentType="${MIME}.${type}+xml"/>`;
  const relation = (id: number, type: string, target: string) =>
    `<Relationship Id="rId${id}" Type="${REL}/${type}" Target="${target}"/>`;
  return zip([
    ["[Content_Types].xml", [
      HEAD, `<Types xmlns="${PKG}/content-types">`,
      '<Default Extension="rels" ContentType="application/',
      'vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      override("workbook.xml", "sheet.main"),
      ...sheets.map((_, i) => override(part(i), "worksheet")),
      override("styles.xml", "styles"), "</Types>",
    ].join("")],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="${PKG}/relationships">`
      + `${relation(1, "officeDocument", "xl/workbook.xml")}</Relationships>`],
    ["xl/workbook.xml", [
      HEAD, `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>`,
      ...names.map((n, i) =>
        `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`),
      "</sheets></workbook>",
    ].join("")],
    ["xl/_rels/workbook.xml.rels", [
      HEAD, `<Relationships xmlns="${PKG}/relationships">`,
      ...sheets.map((_, i) => relation(i + 1, "worksheet", part(i))),
      relation(sheets.length + 1, "styles", "styles.xml"), "</Relationships>",
    ].join("")],
    ...sheets.map((s, i): [string, string] =>
      [`xl/${part(i)}`, worksheet(s)]),
    ["xl/styles.xml", stylesheet()],
  ]);
}

export function listSheet(
  name: string, head: string[], rows: CellValue[][], widths: number[],
  wrap: number[] = [],
): Sheet {
  const wrapped = new Set(wrap);
  return {
    name,
    widths,
    rows: [
      head.map((v) => ({ v, s: "head" as const })),
      ...rows.map((r) => r.map((v, i) =>
        wrapped.has(i) ? { v, s: "wrap" as const } : v)),
    ],
  };
}

export function csv(rows: CellValue[][]): Blob {
  const cell = (v: CellValue) => {
    let text = v == null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = rows.map((r) => r.map(cell).join(";"));
  return new Blob([`\ufeff${lines.join("\r\n")}`], {
    type: "text/csv;charset=utf-8",
  });
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]+/g, " ");
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
