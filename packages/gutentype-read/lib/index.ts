/*
 * The Read track (CONTRACTS § 2): a chapter is the page, typed verse by verse. Every name the contract fixes is
 * exported here with its signature; the rest are additions the tests and other lanes may use.
 */
export { readCopy } from "./copy.ts";
export { keepVisible, lastTypedChar, useKeepVisible } from "./keep-visible.ts";
export { VerseMinutes } from "./minutes.ts";
export { NextVerseOffer } from "./pages/NextVerseOffer.tsx";
export { ReadBookPage } from "./pages/ReadBookPage.tsx";
export { ReadChapterPage } from "./pages/ReadChapterPage.tsx";
export { readIndexBooks, ReadIndexPage } from "./pages/ReadIndexPage.tsx";
export { SharePage } from "./pages/SharePage.tsx";
export { AccountVersesLine } from "./progress/AccountVersesLine.tsx";
export {
  holdsAccountRows,
  IdbReadRows,
  type LocalReadRows,
  readDbName,
  type ReadOwner,
  readStoreName,
  unownedReadDbName,
} from "./progress/local.ts";
export {
  HttpReadRows,
  readSyncPath,
  type RemoteReadRows,
} from "./progress/remote.ts";
export {
  type BookProgress,
  bookProgress,
  chapterCursor,
  chapterProgress,
  type ChapterState,
  isBookDone,
  isChapterDone,
  isVerseRow,
  mergeRows,
  nextUntypedVerse,
  rowKey,
  rowsOf,
  summarize,
  type Summary,
  type VerseRef,
  type VerseRow,
} from "./progress/rows.ts";
export {
  isSignedIn,
  pageOwner,
  readProgress,
  type ReadProgressOptions,
  ReadProgressStore,
  type ReadProgressView,
  syncReadProgress,
  useReadProgress,
} from "./progress/store.ts";
export {
  type FinishedVerse,
  finishVerse,
  parseShareCard,
  type ShareCard,
  shareCardFields,
  shareCardFor,
  type ShareCardText,
  shareCardText,
  sharePath,
  sharePngPath,
  shareQuery,
  shareUrl,
} from "./share/card.ts";
export {
  downloadShareCard,
  drawShareCard,
  shareCardFileName,
  shareCardPng,
  shareCardSize,
} from "./share/draw.ts";
export { ShareCardView } from "./share/ShareCardView.tsx";
export {
  historyPatienceMs,
  useHistory,
  type UseHistoryOptions,
  useHistoryScore,
} from "./use-history.ts";
export {
  type ChapterVerse,
  chapterVerses,
  VerseSession,
} from "./verse-session.ts";
