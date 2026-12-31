import { type History, type Typing } from "./history.ts";
import { type Pair, type Stretch } from "./trend.ts";

/** What one typing did to the score. All of these are whole points as shown, so any run of them sums exactly. */
export type ScoreMove = {
  readonly typing: Typing;
  /** The score with this verse in. */
  readonly score: number;
  /** Against the score before it. 0 for the first verse, where the score starts. */
  readonly by: number;
  /** The verse it pushed out. Null for the first 100. */
  readonly out: Typing | null;
  /** The verse has no record and came out under a third of the usual speed: "likely a stop" (ISC-196). */
  readonly likelyStop: boolean;
};

/** Where the score stands, for the readout and the top of the score page. */
export type ScoreStanding = {
  readonly score: number;
  /** How many verses it rests on, 100 at most: "from 12 verses". */
  readonly verses: number;
  /** The score at the end of the last day typed before the latest one. Null on the first day. */
  readonly before: {
    readonly score: number;
    readonly finishedAt: number;
  } | null;
  /** The lowest and the highest since the first 100 verses. Null with fewer. */
  readonly range: { readonly low: number; readonly high: number } | null;
};

export type ScoreJump = {
  readonly move: ScoreMove;
  /** The move that pushed this verse out again. Null while it still counts. */
  readonly back: ScoreMove | null;
};

/** What a run of typing did to the score, such as a chapter. */
export type ScoreSpan = {
  /** Null where the run begins with the first verse of all. */
  readonly from: number | null;
  readonly to: number;
  /** The verses that came in, and the ones they pushed out. */
  readonly came: Stretch;
  readonly left: Stretch | null;
};

/** One for each typing of the history, in its order: the line on the score page, and the last ten verses. */
export function scoreMoves(history: History): readonly ScoreMove[] {
  void history;
  return [];
}

/** Null only for an empty history. */
export function scoreStanding(history: History): ScoreStanding | null {
  void history;
  return null;
}

/** The verses that moved the score most, the biggest first. */
export function scoreJumps(history: History, most = 5): readonly ScoreJump[] {
  void [history, most];
  return [];
}

/** From just before the first of these typings to just after the last. Null for none. */
export function scoreOver(
  history: History,
  typings: readonly Typing[],
): ScoreSpan | null {
  void [history, typings];
  return null;
}

/**
 * The points that typing the next 100 verses with these numbers would add to the score. Below 0 where they are worse
 * than now, and null for an empty history.
 */
export function worthOf(history: History, numbers: Pair): number | null {
  void [history, numbers];
  return null;
}
