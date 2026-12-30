import { type Day, fmtDay } from "./dates";
import { BUCKETS, type Repeat, bucketOf } from "./searches";
import { counted, num, uniq } from "./util";

const SCALE = 2;
const WIDTH = 1200;
const PAD = 28;
const HEAD = 128;
const LEGEND = 40;
const COLUMNS_HEAD = 40;
const FOOT = 46;
const PILL = { height: 28, gap: 7 };
const FAMILY = 'Onest, "Segoe UI", Arial, sans-serif';
const font = (weight: number, size: number) =>
  `${weight} ${size}px ${FAMILY}`;
const INK = "#16181d";
const MUTED = "#5d616a";
const LINE = "#e3e3df";

function wrap(ctx: CanvasRenderingContext2D, text: string, limit: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(next).width > limit) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  return [...lines, current];
}

function pill(
  ctx: CanvasRenderingContext2D, text: string, colors: [string, string],
  x: number, y: number, width: number,
) {
  ctx.fillStyle = colors[0];
  ctx.beginPath();
  ctx.roundRect(x, y, width, PILL.height, PILL.height / 2);
  ctx.fill();
  ctx.fillStyle = colors[1];
  ctx.fillText(text, x + 10, y + 20);
}

export async function drawTopReport(
  source: Repeat[], built: Day,
): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const rows = [...source].sort((a, b) =>
    b.best.length - a.best.length || b.forecast - a.forecast);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const pillFont = font(600, 16);
  ctx.font = pillFont;
  const pillWidth = (text: string) => ctx.measureText(text).width + 20;

  const sizes = [
    { label: "МНН / форма", width: 320 },
    { label: "Стран", width: 70 },
    { label: "Страны и итог", width: 210 },
    { label: "Прогноз, уп.", width: 124 },
  ];
  const used = sizes.reduce((sum, c) => sum + c.width, 0);
  const columns = [
    ...sizes, { label: "Что делать", width: WIDTH - 2 * PAD - used },
  ].map((c, i, all) => ({
    ...c, x: PAD + all.slice(0, i).reduce((sum, p) => sum + p.width, 0),
  }));

  const layout = rows.map((g) => {
    ctx.font = font(700, 20);
    const name = wrap(ctx, g.gen, columns[0].width - 16);
    ctx.font = font(400, 15);
    const forms = wrap(ctx, g.forms.join(", "), columns[0].width - 16);
    ctx.font = font(400, 17);
    const advice = wrap(ctx, g.advice, columns[4].width - 18);
    ctx.font = pillFont;
    let x = 0;
    let line = 0;
    const pills = g.best.map((s) => {
      const width = pillWidth(s.country);
      if (x && x + width > columns[2].width - 12) {
        x = 0;
        line += 1;
      }
      const at = { text: s.country, bucket: s.bucket, x, line, width };
      x += width + PILL.gap;
      return at;
    });
    const height = 22 + Math.max(
      name.length * 25 + forms.length * 20, advice.length * 24,
      (line + 1) * (PILL.height + PILL.gap),
    );
    return { g, name, forms, advice, pills, height };
  });

  const height = HEAD + LEGEND + COLUMNS_HEAD + FOOT
    + layout.reduce((sum, r) => sum + r.height, 0);
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, height);

  ctx.fillStyle = INK;
  ctx.font = font(700, 31);
  ctx.fillText("Приоритетные поиски — статус нахождения", PAD, 50);
  const countries = uniq(rows.flatMap((g) => g.best.map((x) => x.country)));
  ctx.fillStyle = MUTED;
  ctx.font = font(400, 17);
  ctx.fillText([
    `Данные на ${fmtDay(built)}`, counted(rows.length, "продукт", "продукта", "продуктов"),
    counted(countries.length, "страна", "страны", "стран"),
    `без источника: ${rows.filter((g) => !g.sources.length).length}`,
    `готовый источник: ${rows.filter((g) => g.open && g.ready).length}`,
    `закрыто везде: ${rows.filter((g) => g.done === g.best.length).length}`,
  ].join(" · "), PAD, 84);

  ctx.font = pillFont;
  let x = PAD;
  for (const b of BUCKETS) {
    const width = pillWidth(b.short);
    pill(ctx, b.short, b.image, x, HEAD - 22, width);
    x += width + 10;
  }

  let y = HEAD + LEGEND;
  ctx.fillStyle = "#f4f4f1";
  ctx.fillRect(PAD, y - 6, WIDTH - 2 * PAD, COLUMNS_HEAD - 6);
  ctx.fillStyle = MUTED;
  ctx.font = font(600, 15);
  columns.forEach((c) => ctx.fillText(c.label, c.x + 8, y + 16));
  y += COLUMNS_HEAD;

  for (const r of layout) {
    ctx.strokeStyle = LINE;
    ctx.beginPath();
    ctx.moveTo(PAD, y + r.height - 6);
    ctx.lineTo(WIDTH - PAD, y + r.height - 6);
    ctx.stroke();
    const top = y + 20;
    ctx.fillStyle = INK;
    ctx.font = font(700, 20);
    r.name.forEach((l, i) => ctx.fillText(l, columns[0].x + 8, top + i * 25));
    ctx.font = font(700, 24);
    ctx.fillText(String(r.g.best.length), columns[1].x + 20, top + 2);
    ctx.font = font(400, 17);
    r.advice.forEach((l, i) =>
      ctx.fillText(l, columns[4].x + 10, top + i * 24));
    ctx.textAlign = "right";
    ctx.font = font(600, 18);
    ctx.fillText(
      r.g.forecast ? num(r.g.forecast) : "—",
      columns[3].x + columns[3].width - 14, top,
    );
    ctx.textAlign = "left";
    ctx.fillStyle = MUTED;
    ctx.font = font(400, 15);
    r.forms.forEach((l, i) => ctx.fillText(
      l, columns[0].x + 8, top + r.name.length * 25 + i * 20 - 2,
    ));
    ctx.font = pillFont;
    r.pills.forEach((p) => pill(
      ctx, p.text, bucketOf(p.bucket).image, columns[2].x + 8 + p.x,
      y + p.line * (PILL.height + PILL.gap), p.width,
    ));
    y += r.height;
  }
  ctx.fillStyle = MUTED;
  ctx.font = font(400, 14);
  ctx.fillText(
    "Итог по стране — самый дальний этап среди заводов в ВПЦ "
    + "по МНН и группе формы.", PAD, height - 18,
  );
  return canvas;
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob)
        : reject(new Error("Браузер не смог собрать картинку"))),
      "image/png",
    );
  });
}
