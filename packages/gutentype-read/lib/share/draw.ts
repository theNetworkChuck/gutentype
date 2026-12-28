import {
  cardLayout,
  type Polygon,
  stripBox,
  stripFrom,
  stripShapes,
} from "@gutentype/challenge";
import { type BookInfo, Pack } from "@gutentype/content";
import { type ShareCard, type ShareCardText, shareCardText } from "./card.ts";

/** Open Graph's preferred image size; the server's `/share.png` uses the same. */
export const shareCardSize = { width: 1200, height: 630 } as const;

const screen = "#0C0D0E";
const accent = "#F0A119";
const screenText = "#F3C77A";
const screenHi = "#FFE2A8";
const screenDim = "#C2B08A";
const screenLine = "rgba(194, 176, 138, 0.65)";
const edge = "#BCB49E";
const glowAccent = "rgba(241, 162, 26, 0.55)";

const handFamily = '"Shantell Sans", "Comic Neue", system-ui, sans-serif';
const monoFamily = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

const shortMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function shortDateParts(iso: string): {
  readonly day: string;
  readonly year: string;
} {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: `${shortMonths[m - 1] ?? ""} ${d}`, year: String(y) };
}

function bookVerseCount(pack: Pack, book: BookInfo): number {
  let total = 0;
  book.chapters.forEach((count, index) => {
    const chapter = index + 1;
    for (let verse = 1; verse <= count; verse++) {
      if (!pack.isOmitted(book.id, chapter, verse)) total += 1;
    }
  });
  return total;
}

function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: string,
  family: string,
  size: number,
  maxWidth: number,
): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (px > 36 && ctx.measureText(text).width > maxWidth) {
    px -= 4;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  return px;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function trace(
  ctx: CanvasRenderingContext2D,
  polygons: readonly Polygon[],
): void {
  ctx.beginPath();
  for (const [[x, y], ...rest] of polygons) {
    ctx.moveTo(x, y);
    for (const [x, y] of rest) ctx.lineTo(x, y);
    ctx.closePath();
  }
}

/** All 66 books in one line, the card's own marked. */
function drawStrip(
  ctx: CanvasRenderingContext2D,
  code: string,
  pack: Pack,
  book: string,
): void {
  const shapes = stripShapes(stripFrom(code, pack), book, stripBox);
  ctx.fillStyle = accent;
  trace(ctx, [...shapes.solid, ...shapes.hatch]);
  ctx.fill();
  ctx.strokeStyle = screenLine;
  ctx.lineWidth = 1.5;
  trace(ctx, shapes.outline);
  ctx.stroke();
  ctx.strokeStyle = screenHi;
  ctx.lineWidth = 3;
  trace(ctx, shapes.here);
  ctx.stroke();
}

/** Draws the dark finished-book card onto a 2D context of `shareCardSize`. */
export function drawShareCard(
  ctx: CanvasRenderingContext2D,
  card: ShareCard,
  text: ShareCardText | null = shareCardText(card),
): void {
  const { width, height } = shareCardSize;
  const pad = 64;
  const maxWidth = width - pad * 2;

  ctx.fillStyle = screen;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient?.(
    width * 0.22,
    height * 0.46,
    0,
    width * 0.22,
    height * 0.46,
    width * 0.65,
  );
  if (glow != null) {
    glow.addColorStop(0, "rgba(240, 161, 25, 0.2)");
    glow.addColorStop(0.64, "rgba(240, 161, 25, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.fillStyle = "rgba(255, 248, 236, 0.045)";
  for (let y = 0; y < height; y += 3) {
    ctx.fillRect(0, y, width, 1);
  }

  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 1.5, 1.5, width - 3, height - 3, 7);
  ctx.stroke();

  if (text == null) return;

  const pack = Pack.ALL.find((p) => p.id === card.pack);
  const book = pack?.book(card.book);
  const chapters = book?.chapters.length ?? 0;
  const verses = pack != null && book != null ? bookVerseCount(pack, book) : 0;
  const dateParts = shortDateParts(card.date);
  const strip = card.bible?.books;
  const layout = cardLayout(strip != null);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = screenText;
  ctx.font = `500 19px ${monoFamily}`;
  ctx.fillText(`> FINISHED · ${text.translation.toUpperCase()}`, pad, 82);

  ctx.textAlign = "right";
  ctx.fillStyle = screenHi;
  ctx.font = `700 35px ${handFamily}`;
  ctx.fillText("gutentype.app", width - pad, 86);

  ctx.textAlign = "left";
  ctx.fillStyle = accent;
  const titleSize = fit(
    ctx,
    text.book,
    "700",
    handFamily,
    layout.titleSize,
    maxWidth,
  );
  const titleY = layout.titleTop + Math.round(titleSize * 0.78);
  ctx.save?.();
  ctx.shadowColor = glowAccent;
  ctx.shadowBlur = 24;
  ctx.fillText(text.book, pad, titleY);
  ctx.restore?.();

  if (text.standing != null) {
    ctx.fillStyle = screenHi;
    ctx.font = `700 34px ${handFamily}`;
    ctx.fillText(text.standing, pad, layout.lineY);
  }
  if (strip != null && pack != null) {
    drawStrip(ctx, strip, pack, card.book);
  }

  const readouts: readonly {
    readonly value: string;
    readonly label: string;
  }[] = [
    {
      value: String(chapters),
      label: chapters === 1 ? "CHAPTER" : "CHAPTERS",
    },
    { value: String(verses), label: "VERSES" },
    { value: String(card.wpm), label: "WORDS A MINUTE" },
    { value: `${card.acc}%`, label: "ACCURACY" },
    { value: dateParts.day, label: dateParts.year },
  ];
  const cardWidth = 203;
  const cardGap = 14;
  const cardY = 462;
  const cardHeight = 108;
  readouts.forEach((item, i) => {
    const x = pad + i * (cardWidth + cardGap);
    ctx.fillStyle = screen;
    drawRoundedRect(ctx, x, cardY, cardWidth, cardHeight, 6);
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "rgba(240, 161, 25, 0.07)";
    drawRoundedRect(ctx, x + 2, cardY + 2, cardWidth - 4, cardHeight - 4, 4);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.font = `600 36px ${monoFamily}`;
    ctx.fillText(item.value, x + 18, cardY + 52);

    ctx.fillStyle = screenDim;
    ctx.font = `500 13px ${monoFamily}`;
    ctx.fillText(item.label, x + 18, cardY + 84);
  });
}

async function waitForCardFonts(): Promise<void> {
  const fonts = globalThis.document?.fonts;
  if (fonts == null) return;
  try {
    await Promise.all([
      fonts.load('700 48px "Shantell Sans"'),
      fonts.load('500 18px "IBM Plex Mono"'),
      fonts.load('600 36px "IBM Plex Mono"'),
    ]);
    await fonts.ready;
  } catch {
    // Fall back to whatever faces are available.
  }
}

/** The card as a PNG, drawn in this browser once the card faces have loaded (ISC-18). */
export async function shareCardPng(
  card: ShareCard,
  createCanvas: () => HTMLCanvasElement = () =>
    document.createElement("canvas"),
): Promise<Blob> {
  await waitForCardFonts();
  const canvas = createCanvas();
  canvas.width = shareCardSize.width;
  canvas.height = shareCardSize.height;
  const ctx = canvas.getContext("2d");
  if (ctx == null) {
    throw new Error("Canvas is not available");
  }
  drawShareCard(ctx, card);
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob != null) {
        resolve(blob);
      } else {
        reject(new Error("The card could not be drawn"));
      }
    }, "image/png");
  });
}

export function shareCardFileName(card: ShareCard): string {
  return `gutentype-${card.book}-${card.pack}-${card.date}.png`;
}

/** Saves the card's PNG through a temporary download link. */
export async function downloadShareCard(card: ShareCard): Promise<void> {
  const blob = await shareCardPng(card);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = shareCardFileName(card);
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
