/** Every Gutentype route, one list for the browser routes, the server's SSR controller and the footer. */
export const GutentypePaths = {
  home: "/",
  read: "/read",
  readBook: "/read/:book",
  readChapter: "/read/:book/:chapter",
  share: "/share",
  sharePng: "/share.png",
  translations: "/translations",
  privacy: "/privacy",
  donate: "/donate",
  account: "/account",
  help: "/help",
  learn: "/learn",
  learnScore: "/learn/score",
  learnDrill: "/learn/drill",
  leaderboard: "/leaderboard",
} as const;

/**
 * Which drawing of the share picture an address means: the picture is served as unchanging for a year, so the address
 * changes when the drawing does. The server draws the same picture whatever it says.
 */
export const sharePictureVersion = "ink";

export const readBookPath = (book: string) => `/read/${book}`;
export const readChapterPath = (book: string, chapter: number) =>
  `/read/${book}/${chapter}`;

/** The four rows of Learn past the letters, in order. Learn's address with one of them after the `#` opens it. */
export const learnRows = ["now", "chart", "work", "ways"] as const;
export type LearnRow = (typeof learnRows)[number];
export const learnRowPath = (row: LearnRow) => `${GutentypePaths.learn}#${row}`;

/** Where Learn says whether the keystrokes are saved. */
export const learnKeysId = "keys";
export const learnKeysPath = `${GutentypePaths.learn}#${learnKeysId}`;

/** What a drill is of, as its address says it, so that a reload or Back finds the same drill. */
export type DrillAddress =
  /** The words that cost most in a chapter. */
  | {
      readonly kind: "words";
      readonly pack: string;
      readonly book: string;
      readonly chapter: number;
    }
  /** A spot's own places, by the engine's `spotId`. */
  | { readonly kind: "spot"; readonly spot: string }
  /** A whole verse, for fewer misses or for speed. */
  | {
      readonly kind: "clean" | "fast";
      readonly pack: string;
      readonly book: string;
      readonly chapter: number;
      readonly verse: number;
    };

export function drillPath(address: DrillAddress): string {
  const query = new URLSearchParams(
    Object.entries(address).map(([name, value]) => [name, String(value)]),
  );
  return `${GutentypePaths.learnDrill}?${query}`;
}

/**
 * The drill an address names, or null where it names none. Only the form is checked: whether the translation has the
 * verse, or the person the spot, is for the drill page to find out.
 */
export function parseDrillAddress(query: URLSearchParams): DrillAddress | null {
  const text = (name: string) => query.get(name) || null;
  const number = (name: string) => {
    const value = query.get(name) ?? "";
    return /^[1-9]\d{0,2}$/.test(value) ? Number(value) : null;
  };
  const kind = query.get("kind");
  if (kind === "spot") {
    const spot = text("spot");
    return spot != null ? { kind, spot } : null;
  }
  const pack = text("pack");
  const book = text("book");
  const chapter = number("chapter");
  if (pack == null || book == null || chapter == null) return null;
  if (kind === "words") return { kind, pack, book, chapter };
  const verse = number("verse");
  return (kind === "clean" || kind === "fast") && verse != null
    ? { kind, pack, book, chapter, verse }
    : null;
}

export const repoUrl = "https://github.com/theNetworkChuck/gutentype";

/** The deployed commit, defined at build time by the `@keybr/thirdparties` stub's webpack env. */
export const gitSha: string = process.env.GIT_SHA || "dev";

export const sourceUrl = (sha: string = gitSha) =>
  sha === "dev" ? repoUrl : `${repoUrl}/tree/${sha}`;

/** The footer on every page (ISC-32): label, then path or URL. */
export const footerLinks = (sha: string = gitSha) =>
  [
    { label: "Source", href: sourceUrl(sha) },
    { label: "Privacy", href: GutentypePaths.privacy },
    { label: "Translations", href: GutentypePaths.translations },
    { label: "Donate", href: GutentypePaths.donate },
  ] as const;

/** Keybr routes that answer 404 unless their env flag is on (ISC-50). */
export const flaggedRoutes = {
  GUTENTYPE_MULTIPLAYER: [
    /^(\/[a-z]{2}(-[a-z]+)?)?\/multiplayer$/i,
    /^\/_\/game(\/|$)/,
  ],
  GUTENTYPE_HIGHSCORES: [
    /^(\/[a-z]{2}(-[a-z]+)?)?\/high-scores$/i,
    /^\/_\/high-scores$/,
  ],
} as const;
