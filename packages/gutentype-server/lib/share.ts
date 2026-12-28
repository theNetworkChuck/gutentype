import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countBible } from "@gutentype/challenge/lib/bible-count.ts";
import { type ShareStanding } from "@gutentype/challenge/lib/contract.ts";
import {
  cardLayout,
  type Polygon,
  readStrip,
  standingText,
  stripBox,
  stripFrom,
  stripShapes,
} from "@gutentype/challenge/lib/strip.ts";
import { type BookInfo, Pack, translationLabel } from "@gutentype/content";
import { type Resvg } from "@resvg/resvg-js";
import {
  handBoldTtf,
  handFontFamily,
  monoFontFamily,
  monoMediumTtf,
  monoSemiBoldTtf,
} from "./font-data.ts";

/*
 * The finished-book card (ISC-18, ISC-55; CONTRACTS § 3). The share URL carries the card itself, so nothing is
 * stored for anyone: `pack, book, wpm, acc, date` and the whole-Bible standing `typed, total, books` (ISC-109), which a
 * link made before the card had it lacks. Any other query field is ignored and never reaches the page, the image or the
 * og:image link.
 */

export type ShareCard = {
  readonly pack: Pack;
  readonly book: BookInfo;
  /** Words per minute, as the browser sent it. */
  readonly wpm: number;
  /** Accuracy 0..1 (the query may say `0.98` or `98`). */
  readonly acc: number;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  /** Verses typed out of the whole Bible's total, and the strip; null on an older link. */
  readonly bible: ShareStanding | null;
  /** The card's fields exactly as they came, in order, for the og:image link. */
  readonly query: string;
};

/** What the picture draws. */
type CardPicture = Pick<ShareCard, "pack" | "book" | "wpm" | "acc" | "date"> & {
  readonly bible?: ShareStanding | null;
};

const numberPattern = /^\d{1,4}(\.\d{1,4})?$/;

/** The standing, or null when a number is missing or wrong: the card then shows without it, as an older link's does. */
function parseStanding(
  params: URLSearchParams,
  pack: Pack,
  book: BookInfo,
): ShareStanding | null {
  const typed = params.get("typed") ?? "";
  const { total } = countBible([], pack);
  const books = readStrip(params.get("books"), pack, book.id);
  return params.get("total") === String(total) &&
    /^\d{1,5}$/.test(typed) &&
    Number(typed) <= total
    ? { typed: Number(typed), total, ...(books && { books }) }
    : null;
}

/** The card in a share query, or null when any of its first five fields is missing or wrong. */
export function parseShareCard(params: URLSearchParams): ShareCard | null {
  const raw = {
    pack: params.get("pack"),
    book: params.get("book"),
    wpm: params.get("wpm"),
    acc: params.get("acc"),
    date: params.get("date"),
  };
  const pack = Pack.ALL.find((p) => p.id === raw.pack);
  const book = pack != null && raw.book != null ? pack.book(raw.book) : null;
  if (pack == null || book == null) return null;
  if (raw.wpm == null || !numberPattern.test(raw.wpm)) return null;
  const wpm = Number(raw.wpm);
  if (!(wpm >= 0 && wpm <= 400)) return null;
  if (raw.acc == null || !numberPattern.test(raw.acc)) return null;
  let acc = Number(raw.acc);
  if (acc > 1) acc /= 100; // A percent.
  if (!(acc >= 0 && acc <= 1)) return null;
  if (raw.date == null || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
  const date = new Date(`${raw.date}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== raw.date
  )
    return null;
  const bible = parseStanding(params, pack, book);
  const query = new URLSearchParams({
    pack: pack.id,
    book: book.id,
    wpm: raw.wpm,
    acc: raw.acc,
    date: raw.date,
    ...(bible != null && {
      typed: String(bible.typed),
      total: String(bible.total),
    }),
    ...(bible?.books != null && { books: bible.books }),
  }).toString();
  return { pack, book, wpm, acc, date: raw.date, bible, query };
}

/** The card's lines, shared by the page and the image so they always say the same thing. */
export function shareLines(card: CardPicture) {
  return {
    book: card.book.name,
    translation: translationLabel(card.pack),
    speed: `${Math.round(card.wpm)} WPM`,
    accuracy: `${Math.round(card.acc * 100)}% accuracy`,
    date: card.date,
    /** The whole-Bible standing (ISC-109); null on an older link's card. */
    standing: card.bible != null ? standingText(card.bible) : null,
  };
}

export const shareImageSize = { width: 1200, height: 630 } as const;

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

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type ShareCardReadout = {
  readonly value: string;
  readonly label: string;
};

/** The five readouts shown on the finished-book card (shared by SSR `/share` and `/share.png`). */
export function shareCardReadouts(
  card: Pick<ShareCard, "pack" | "book" | "wpm" | "acc" | "date">,
): readonly ShareCardReadout[] {
  const chapters = card.book.chapters.length;
  const verses = bookVerseCount(card.pack, card.book);
  const dateParts = shortDateParts(card.date);
  return [
    {
      value: String(chapters),
      label: chapters === 1 ? "Chapter" : "Chapters",
    },
    { value: String(verses), label: "Verses" },
    { value: String(Math.round(card.wpm)), label: "Words a minute" },
    { value: `${Math.round(card.acc * 100)}%`, label: "Accuracy" },
    { value: dateParts.day, label: dateParts.year },
  ];
}

const pathOf = (polygons: readonly Polygon[]) =>
  polygons
    .map(
      (points) =>
        `M${points.map((p) => p.map((n) => n.toFixed(2)).join(" ")).join("L")}Z`,
    )
    .join("");

/** All 66 books in one line, the card's own marked, as the browser draws it. */
function stripSvg({ pack, book }: CardPicture, code: string): string {
  const shapes = stripShapes(stripFrom(code, pack), book.id, stripBox);
  return [
    `<path d="${pathOf([...shapes.solid, ...shapes.hatch])}" fill="#F0A119"/>`,
    `<path d="${pathOf(shapes.outline)}" fill="none" stroke="#C2B08A" stroke-opacity="0.65" stroke-width="1.5"/>`,
    `<path d="${pathOf(shapes.here)}" fill="none" stroke="#FFE2A8" stroke-width="3"/>`,
  ].join("");
}

export function shareSvg(card: CardPicture): string {
  const { width, height } = shareImageSize;
  const lines = shareLines(card);
  const strip = card.bible?.books;
  const layout = cardLayout(strip != null);
  const titleSize = Math.min(
    layout.titleSize,
    Math.floor(1060 / (lines.book.length * 0.62)),
  );
  const titleY = layout.titleTop + Math.round(titleSize * 0.78);
  const readouts = shareCardReadouts(card);
  const cardWidth = 203;
  const cardGap = 14;
  const cardY = 462;
  const cardHeight = 108;
  const readoutMarkup = readouts
    .map((item, i) => {
      const x = 64 + i * (cardWidth + cardGap);
      return [
        `<rect x="${x}" y="${cardY}" width="${cardWidth}" height="${cardHeight}" rx="6" fill="#0C0D0E" stroke="#BCB49E" stroke-width="2"/>`,
        `<rect x="${x + 2}" y="${cardY + 2}" width="${cardWidth - 4}" height="${cardHeight - 4}" rx="4" fill="#F0A119" fill-opacity="0.07"/>`,
        `<text x="${x + 18}" y="${cardY + 52}" font-family="${monoFontFamily}" font-weight="600" font-size="36" fill="#F0A119">${escapeXml(item.value)}</text>`,
        `<text x="${x + 18}" y="${cardY + 84}" font-family="${monoFontFamily}" font-weight="500" font-size="13" letter-spacing="1.1" fill="#C2B08A">${escapeXml(item.label.toUpperCase())}</text>`,
      ].join("");
    })
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs>`,
    `<radialGradient id="gt-glow" cx="22%" cy="46%" r="68%">`,
    `<stop offset="0%" stop-color="#F0A119" stop-opacity="0.20"/>`,
    `<stop offset="64%" stop-color="#F0A119" stop-opacity="0"/>`,
    `</radialGradient>`,
    `<pattern id="gt-scan" width="4" height="3" patternUnits="userSpaceOnUse">`,
    `<rect width="4" height="1" fill="#FFF8EC" fill-opacity="0.045"/>`,
    `</pattern>`,
    `<filter id="gt-title-glow" x="-10%" y="-20%" width="120%" height="140%">`,
    `<feGaussianBlur stdDeviation="10" result="blur"/>`,
    `<feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>`,
    `</filter>`,
    `</defs>`,
    `<rect width="${width}" height="${height}" fill="#0C0D0E"/>`,
    `<rect width="${width}" height="${height}" fill="url(#gt-glow)"/>`,
    `<rect width="${width}" height="${height}" fill="url(#gt-scan)"/>`,
    `<rect x="1.5" y="1.5" width="${width - 3}" height="${height - 3}" rx="7" fill="none" stroke="#BCB49E" stroke-width="3"/>`,
    `<text x="64" y="82" font-family="${monoFontFamily}" font-weight="500" font-size="19" letter-spacing="2.4" fill="#F3C77A">&gt; FINISHED · ${escapeXml(lines.translation.toUpperCase())}</text>`,
    `<text x="1136" y="86" text-anchor="end" font-family="${handFontFamily}" font-size="35" font-weight="700" fill="#FFE2A8">gutentype.app</text>`,
    `<text x="64" y="${titleY}" font-family="${handFontFamily}" font-size="${titleSize}" font-weight="700" letter-spacing="4" fill="#F0A119" filter="url(#gt-title-glow)">${escapeXml(lines.book)}</text>`,
    lines.standing == null
      ? ""
      : `<text x="64" y="${layout.lineY}" font-family="${handFontFamily}" font-size="34" font-weight="700" fill="#FFE2A8">${escapeXml(lines.standing)}</text>`,
    strip == null ? "" : stripSvg(card, strip),
    readoutMarkup,
    `</svg>`,
  ].join("");
}

let fontFiles: Promise<string[]> | null = null;

/** The shipped fonts as files resvg can load; written once per process to a private temp directory. */
export function shippedFontFiles(): Promise<string[]> {
  if (fontFiles == null) {
    fontFiles = (async () => {
      const hash = createHash("sha256")
        .update(handBoldTtf)
        .update(monoMediumTtf)
        .update(monoSemiBoldTtf)
        .digest("hex")
        .slice(0, 12);
      const dir = join(tmpdir(), `gutentype-fonts-${process.pid}-${hash}`);
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const files = [
        join(dir, "ShantellSans-Bold.ttf"),
        join(dir, "IBMPlexMono-Medium.ttf"),
        join(dir, "IBMPlexMono-SemiBold.ttf"),
      ];
      await writeFile(files[0], Buffer.from(handBoldTtf, "base64"));
      await writeFile(files[1], Buffer.from(monoMediumTtf, "base64"));
      await writeFile(files[2], Buffer.from(monoSemiBoldTtf, "base64"));
      return files;
    })();
    fontFiles.catch(() => (fontFiles = null));
  }
  return fontFiles;
}

type ResvgModule = { readonly Resvg: typeof Resvg };

let resvg: Promise<ResvgModule> | null = null;

/** `@resvg/resvg-js` is a native module, so the server bundle loads it from node_modules at run time. */
function loadResvg(): Promise<ResvgModule> {
  if (resvg == null) {
    resvg = import(
      /* webpackIgnore: true */ "@resvg/resvg-js"
    ) as Promise<ResvgModule>;
    resvg.catch(() => (resvg = null));
  }
  return resvg;
}

export type ShareImage = {
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
  /** Raw RGBA pixels. */
  readonly pixels: Buffer;
  /** Lit pixels on the dark card (text, borders and accents). */
  readonly inkPixels: number;
};

/** Renders a share-card SVG with the shipped fonts only (system fonts off). */
export async function renderShareSvg(
  svg: string,
  options?: { readonly fontFiles?: readonly string[] },
): Promise<ShareImage> {
  const { Resvg } = await loadResvg();
  const rendered = new Resvg(svg, {
    font: {
      loadSystemFonts: false,
      fontFiles: [...(options?.fontFiles ?? (await shippedFontFiles()))],
      defaultFontFamily: monoFontFamily,
    },
  }).render();
  const pixels = Buffer.from(rendered.pixels);
  let inkPixels = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > 128 || pixels[i + 1] > 128 || pixels[i + 2] > 128)
      inkPixels++;
  }
  return {
    png: Buffer.from(rendered.asPng()),
    width: rendered.width,
    height: rendered.height,
    pixels,
    inkPixels,
  };
}

/** Renders the card to a PNG with the shipped font only (system fonts off). */
export async function renderShareImage(
  card: Omit<CardPicture, "pack" | "book"> & {
    readonly pack: string;
    readonly book: string;
  },
): Promise<ShareImage> {
  const pack = Pack.ALL.get(card.pack);
  const book = pack.book(card.book);
  if (book == null) {
    throw new TypeError(`Unknown book ${card.book}`);
  }
  return await renderShareSvg(shareSvg({ ...card, pack, book }));
}

const cache = new Map<string, Buffer>();
const cacheSize = 200;

/** The PNG for a parsed card, from a small in-memory cache (Cloudflare caches it in front as well). */
export async function sharePng(card: ShareCard): Promise<Buffer> {
  let png = cache.get(card.query);
  if (png == null) {
    png = (await renderShareSvg(shareSvg(card))).png;
    if (cache.size >= cacheSize) {
      cache.delete(cache.keys().next().value!);
    }
    cache.set(card.query, png);
  }
  return png;
}
