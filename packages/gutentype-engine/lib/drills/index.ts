import { type ChapterLocation, type History, typingsIn } from "../history.ts";
import { type VerseLocation } from "../record.ts";
import {
  type SentencePattern,
  sentencePatterns,
  type Spot,
} from "../spots/catalogue.ts";
import { costlyWords, type Phrase } from "../words.ts";
import {
  latestOfEach,
  realText,
  spotItems,
  verseDrill,
  wordItems,
} from "./items.ts";
import { safeFrom } from "./safe.ts";

export * from "./pass.ts";
export * from "./since.ts";
export * from "./store.ts";

/** Which drill: what a button asks for, the address says, and a result remembers. Plain JSON. */
export type DrillRequest =
  | ({ readonly kind: "words" } & ChapterLocation)
  | { readonly kind: "spot"; readonly spot: Spot }
  /** The verse of the latest 100 with the most missed keys. */
  | { readonly kind: "clean" }
  /** The slowest verse of the latest 100 that holds no stop. */
  | { readonly kind: "fast" };

export type DrillKind = DrillRequest["kind"];

/** The beginner's lists, of one translation: `{ pack: pack.id, ...(await loadLearn(pack)) }` with the content package. */
export type DrillBlocklist = {
  /** The translation the lists were made from. A drill takes only verses of it. */
  readonly pack: string;
  readonly blocklist: readonly string[];
  readonly divineNames: readonly string[];
};

/** How something was typed. */
export type DrillNumbers = {
  /** Characters a minute, stops left out. */
  readonly speed: number;
  /** Missed keys each time it was typed: a mean where it was typed more than once. */
  readonly misses: number;
};

/** One word or place to type inside its own phrase. */
export type DrillItem = VerseLocation & {
  /** The marked part of the phrase. */
  readonly word: string;
  readonly phrase: Phrase;
  /** In Read, before the drill. */
  readonly before: DrillNumbers;
};

/** Five at most, one at least. The mark: each clean three times in a row (`cleanRuns`). */
export type WordDrill = {
  readonly kind: "words" | "spot";
  readonly request: DrillRequest;
  readonly items: readonly DrillItem[];
};

export type VerseDrill = VerseLocation & {
  readonly request: DrillRequest;
  /** The whole verse. */
  readonly text: string;
  /** In Read, before the drill, and when that was. */
  readonly before: DrillNumbers;
  readonly finishedAt: number;
} & (
    | {
        readonly kind: "clean";
        /** Passed with so many misses at most. */
        readonly mostMisses: number;
      }
    | {
        readonly kind: "fast";
        /** Passed at this speed or faster: characters a minute, a whole number of words a minute. */
        readonly leastSpeed: number;
      }
  );

export type Drill = WordDrill | VerseDrill;

/**
 * The drill, from the person's own Read typing and the real text of the blocklist's translation (ISC-197). Null where
 * there is nothing to drill: no typing in that translation, no record of it, only words the blocklist keeps out, or a
 * chapter asked for in another translation.
 */
export function makeDrill(
  request: DrillRequest,
  history: History,
  blocked: DrillBlocklist,
): Drill | null {
  const safe = safeFrom(blocked);
  const { facts } = history;
  const words = (kind: WordDrill["kind"], items: readonly DrillItem[]) =>
    items.length > 0 ? { kind, request, items } : null;
  switch (request.kind) {
    case "words": {
      if (request.pack !== blocked.pack) return null;
      const typings = latestOfEach(
        typingsIn(history, request).filter(
          (typing) => typing.record != null && realText(typing, facts) != null,
        ),
      );
      // All of them, because the lists can keep some of the dearest out.
      return words(
        "words",
        wordItems(costlyWords(typings, history, Infinity), typings, safe),
      );
    }
    case "spot": {
      const typings = latestOfEach(
        history.typings.filter(
          ({ pack, record }) => pack === blocked.pack && record != null,
        ),
      );
      return words("spot", spotItems(request.spot, typings, facts, safe));
    }
    case "clean":
    case "fast": {
      const typings = history.typings
        .filter(({ pack }) => pack === blocked.pack)
        .slice(-latestVerses);
      return verseDrill(request.kind, latestOfEach(typings), facts, safe);
    }
  }
}

/** The typings that the clean and the faster verse are chosen from. */
const latestVerses = 100;

/** The part of the drill page's address after the "?". */
export function drillQuery(request: DrillRequest): string {
  const params = new URLSearchParams({ drill: request.kind });
  if (request.kind === "words") {
    params.set("pack", request.pack);
    params.set("book", request.book);
    params.set("chapter", String(request.chapter));
  } else if (request.kind === "spot") {
    params.set("level", request.spot.level);
    params.set("value", request.spot.value);
  }
  return params.toString();
}

/** What an address asks for. Null for anything `drillQuery` does not write. */
export function parseDrillQuery(params: URLSearchParams): DrillRequest | null {
  const kind = params.get("drill");
  switch (kind) {
    case "clean":
    case "fast":
      return { kind };
    case "words": {
      const pack = params.get("pack");
      const book = params.get("book");
      const chapter = params.get("chapter") ?? "";
      return pack && book && /^[1-9]\d{0,2}$/.test(chapter)
        ? { kind, pack, book, chapter: Number(chapter) }
        : null;
    }
    case "spot": {
      const spot = spotFrom(params.get("level"), params.get("value"));
      return spot && { kind, spot };
    }
    default:
      return null;
  }
}

function spotFrom(level: string | null, value: string | null): Spot | null {
  if (!value) return null;
  switch (level) {
    case "letter":
    case "word":
    case "symbol":
      return { level, value };
    case "pattern":
      return Object.hasOwn(sentencePatterns, value)
        ? { level, value: value as SentencePattern }
        : null;
    default:
      return null;
  }
}
