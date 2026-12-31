import { startOfDay } from "./calendar.ts";
import { type History, type Typing } from "./history.ts";
import { scoreOf, scoreWindow } from "./score.ts";
import { type Pair, rolling, type Stretch, stretch } from "./trend.ts";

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

const worked = new WeakMap<History, readonly ScoreMove[]>();

/** One for each typing of the history, in its order: the line on the score page, and the last ten verses. */
export function scoreMoves(history: History): readonly ScoreMove[] {
  let moves = worked.get(history);
  if (moves == null) {
    moves = findMoves(history);
    worked.set(history, moves);
  }
  return moves;
}

function findMoves(history: History): ScoreMove[] {
  const { typings } = history;
  const scores = rolling(history, scoreWindow).map(({ speed, accuracy }) =>
    scoreOf(speed, accuracy),
  );
  let before = 0; // The speeds so far, whose mean is the usual one.
  return typings.map((typing, i) => {
    const { record, speed } = typing;
    const likelyStop = record == null && i > 0 && speed < before / i / 3;
    before += speed;
    return {
      typing,
      score: scores[i],
      by: i === 0 ? 0 : scores[i] - scores[i - 1],
      out: typings[i - scoreWindow] ?? null,
      likelyStop,
    };
  });
}

/** Null only for an empty history. */
export function scoreStanding(history: History): ScoreStanding | null {
  const moves = scoreMoves(history);
  const last = moves.at(-1);
  if (last == null) return null;
  const day = startOfDay(last.typing.finishedAt);
  const before = moves.findLast(({ typing }) => typing.finishedAt < day);
  const settled = moves.slice(scoreWindow - 1).map(({ score }) => score);
  return {
    score: last.score,
    verses: Math.min(moves.length, scoreWindow),
    before: before
      ? { score: before.score, finishedAt: before.typing.finishedAt }
      : null,
    range:
      settled.length > 0
        ? {
            low: settled.reduce((a, b) => Math.min(a, b)),
            high: settled.reduce((a, b) => Math.max(a, b)),
          }
        : null,
  };
}

/**
 * The verses that took the most off the score, the biggest first. They are picked by how far each fell below the score
 * it joined and not by the points: those also turn on the verse pushed out, and early on, with few verses behind the
 * score, any verse moves it far.
 */
export function scoreJumps(history: History, most = 5): readonly ScoreJump[] {
  const moves = scoreMoves(history);
  return moves
    .filter(({ by }) => by < 0)
    .map((move) => {
      const { index, speed, accuracy } = move.typing;
      return { move, fell: moves[index - 1].score - scoreOf(speed, accuracy) };
    })
    .filter(({ fell }) => fell > 0)
    .sort((a, b) => b.fell - a.fell)
    .slice(0, most)
    .map(({ move }) => ({
      move,
      back: moves[move.typing.index + scoreWindow] ?? null,
    }))
    .sort((a, b) => a.move.by - b.move.by);
}

/** From just before the first of these typings to just after the last. Null for none. */
export function scoreOver(
  history: History,
  typings: readonly Typing[],
): ScoreSpan | null {
  const came = stretch(typings);
  if (came == null) return null;
  const moves = scoreMoves(history);
  const places = typings.map(({ index }) => index);
  const first = places.reduce((a, b) => Math.min(a, b));
  const last = places.reduce((a, b) => Math.max(a, b));
  // A run of more than 100 verses pushes out its own first ones too: those are not what it took the place of.
  const left = places.flatMap((index) => moves[index].out ?? []);
  return {
    from: moves[first - 1]?.score ?? null,
    to: moves[last].score,
    came,
    left: stretch(left.filter(({ index }) => index < first)),
  };
}

/**
 * The points that typing the next 100 verses with these numbers would add to the score. Below 0 where they are worse
 * than now, and null for an empty history.
 */
export function worthOf(history: History, numbers: Pair): number | null {
  const now = scoreMoves(history).at(-1);
  if (now == null) return null;
  return scoreOf(numbers.speed, numbers.accuracy) - now.score;
}
