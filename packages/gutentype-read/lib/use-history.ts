import { accountOfPage, type ScoreView, useScore } from "@gutentype/challenge";
import { type BookText, loadBook, Pack } from "@gutentype/content";
import {
  type ChapterLocation,
  type History,
  historyOf,
  type HistoryView,
  keysStore,
  openKeys,
  type TypedVerse,
  type VerseFacts,
} from "@gutentype/engine";
import { PageDataContext } from "@keybr/pages-shared";
import {
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { type VerseRow } from "./progress/rows.ts";
import { readProgress, type ReadProgressView } from "./progress/store.ts";

/** How long a page waits for the account's verses, or for a book's text, before it goes on with what it has. */
export const historyPatienceMs = 3000;

export type UseHistoryOptions = {
  /**
   * Also gather the text of the books where a verse has no keystroke record, which its missed keys and the clean and
   * the faster verse need. A page that shows only speeds, accuracy or the score leaves it out.
   */
  readonly texts?: boolean;
};

const packs = [...Pack.ALL];

const packOf = (id: string) => packs.find((pack) => pack.id === id) ?? null;

type Books = ReadonlyMap<string, BookText>;

/** The texts loaded so far, one for the whole page, so that every part of it has the same history. */
const loadedBooks = (() => {
  let books: Books = new Map();
  const listeners = new Set<() => void>();
  return {
    get: (): Books => books,
    add(found: readonly (readonly [string, BookText])[]): void {
      const added = found.filter(([key]) => !books.has(key));
      if (added.length === 0) return;
      books = new Map([...books, ...added]);
      for (const notify of listeners) notify();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
})();

const verseCounts = new Map<string, number>();

/** Asked for every verse of a history, so each chapter is counted once. */
function versesIn({ pack: id, book, chapter }: ChapterLocation): number {
  const key = `${id}/${book}/${chapter}`;
  let verses = verseCounts.get(key);
  if (verses == null) {
    const pack = packOf(id);
    const count = pack?.book(book)?.chapters[chapter - 1] ?? 0;
    verses = 0;
    for (let verse = 1; verse <= count; verse++) {
      if (!pack!.isOmitted(book, chapter, verse)) verses++;
    }
    verseCounts.set(key, verses);
  }
  return verses;
}

const factsOf = (books: Books): VerseFacts => ({
  versesIn,
  textOf: ({ pack, book, chapter, verse }) =>
    books.get(`${pack}/${book}`)?.chapters[chapter - 1]?.[verse - 1] || null,
});

type Rows = Pick<HistoryView, "rows" | "complete" | "failed">;

/** One value for as long as no pack's view changes, as `useSyncExternalStore` asks. */
const rowsNow = (() => {
  let views: ReadProgressView[] = [];
  let last: Rows = { rows: [], complete: false, failed: false };
  return (): Rows => {
    const now = packs.map(({ id }) => readProgress.view(id));
    if (now.some((view, i) => view !== views[i])) {
      const same = now.every((view, i) => view.rows === views[i]?.rows);
      views = now;
      const loading = now.some((view) => view.loading);
      const failed = now.some((view) => view.failed);
      last = {
        rows: same ? last.rows : now.flatMap(({ rows }) => rows),
        complete: !loading && !failed,
        failed: !loading && failed,
      };
    }
    return last;
  };
})();

/** Every part of a page that asks gets the one history, worked out once for the same rows, records and books. */
const gather = (() => {
  let last: {
    readonly rows: readonly VerseRow[];
    readonly records: readonly TypedVerse[];
    readonly books: Books;
    readonly history: History;
  } | null = null;
  return (
    rows: readonly VerseRow[],
    records: readonly TypedVerse[],
    books: Books,
  ): History => {
    if (
      last?.rows !== rows ||
      last.records !== records ||
      last.books !== books
    ) {
      const history = historyOf(rows, records, factsOf(books));
      last = { rows, records, books, history };
    }
    return last.history;
  };
})();

/** The books with a typing that no record tells the length of. */
const booksWanted = ({ typings }: History): string[] => [
  ...new Set(
    typings
      .filter(({ record }) => record == null)
      .map(({ pack, book }) => `${pack}/${book}`),
  ),
];

async function loadBooks(wanted: readonly string[]): Promise<void> {
  const loaded = await Promise.all(
    wanted.map(async (key) => {
      const [id, book] = key.split("/");
      const pack = packOf(id);
      if (pack?.book(book) == null) return null;
      return loadBook(pack, book).then(
        (text) => [key, text] as const,
        () => null, // Its missed keys stay unknown, and the rest of the history is there.
      );
    }),
  );
  loadedBooks.add(loaded.filter((entry) => entry != null));
}

/**
 * The history of whoever this page is for, live: Read's rows of every translation and the keystroke records, which only
 * this package can reach together. Every number on Learn, the score page and a chapter's result comes from it.
 */
export function useHistory({
  texts = false,
}: UseHistoryOptions = {}): HistoryView {
  useContext(PageDataContext); // Another person's page (sign-in) draws again.
  const [account] = useState(accountOfPage);
  const [opened, setOpened] = useState(false);
  const [late, setLate] = useState(false);
  const [tried, setTried] = useState<string | null>(null);
  const books = useSyncExternalStore(
    loadedBooks.subscribe,
    loadedBooks.get,
    loadedBooks.get,
  );
  const keys = useSyncExternalStore(
    keysStore.subscribe,
    keysStore.getSnapshot,
    keysStore.getSnapshot,
  );
  const { rows, complete, failed } = useSyncExternalStore(
    readProgress.subscribe,
    rowsNow,
    rowsNow,
  );

  useEffect(() => {
    let left = false;
    const done = () => {
      if (!left) setOpened(true);
    };
    for (const { id } of packs) void readProgress.load(id);
    openKeys(account, keysStore).then(done, done);
    const timer = window.setTimeout(() => setLate(true), historyPatienceMs);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [account]);

  const history = gather(rows, keys.records, books);
  const wanted = useMemo(
    () => (texts ? booksWanted(history).join(" ") : ""),
    [texts, history],
  );
  useEffect(() => {
    if (wanted === "") return;
    let left = false;
    const have = loadedBooks.get();
    const missing = wanted.split(" ").filter((key) => !have.has(key));
    void loadBooks(missing).then(() => {
      if (!left) setTried(wanted);
    });
    return () => {
      left = true;
    };
  }, [wanted]);

  const owner = account?.id ?? null;
  const answered = opened && !keys.pending && (complete || failed);
  const read = wanted === "" || wanted === tried;
  // The server's page and the first one here draw the same, also with both stores already read.
  const pending = !late && !(answered && read);
  return useMemo(
    () => ({
      history,
      rows,
      // The page's account and not the keystroke store's owner, which waits for the server and stays null if it refuses.
      owner,
      pending,
      complete: opened && !keys.pending && complete,
      failed,
    }),
    [history, rows, owner, keys.pending, pending, opened, complete, failed],
  );
}

/** The score as every page shows it, from the history. */
export const useHistoryScore = (): ScoreView => useScore(useHistory());
