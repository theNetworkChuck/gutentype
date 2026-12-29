import { compactVerse, type TypedVerse } from "../record.ts";
import {
  type KeysLedger,
  type KeysMissing,
  KeysNotErased,
  type KeysStore,
  missingTotal,
} from "../store.ts";
import { type KeysAccount, keysAgreement } from "./agreement.ts";
import { eraseMarks, pulledMarks } from "./marks.ts";
import { batches, getPage, putBatch, typedVerse } from "./remote.ts";

/** Every translation a record can be in. The content package reads this one, so a test holds the two lists equal. */
export const keysPacks: readonly string[] = ["bsb", "kjv"];

/**
 * "refused": the browser is no longer signed in as this account. "unavailable": something is still to be sent or read,
 * and the next call tries again.
 */
export type KeysSyncResult =
  "signed-out" | "consent-required" | "synced" | "refused" | "unavailable";

/** How long a page whose person may have signed out since, and signing out, wait for the server. */
const waitMs = 5000;

/**
 * An ordinary page reads on from where the last one stopped. Once a day it reads the whole record, for verses another
 * browser typed earlier and sent later.
 */
const fullPullMs = 24 * 60 * 60 * 1000;

type Sync = {
  /** The account's record was read on this page. */
  readonly pulled: Set<string>;
  /** The server said that these accounts hold no keystrokes. */
  readonly empty: Set<string>;
  last: Promise<unknown>;
  /** Not begun yet, so whoever asks for the same account can wait for it. */
  next: {
    readonly owner: string;
    readonly done: Promise<KeysSyncResult>;
  } | null;
  /** Counts the erases: what was read before one is not written after it. */
  erased: number;
};

const syncs = new WeakMap<KeysStore, Sync>();

function syncOf(store: KeysStore): Sync {
  let sync = syncs.get(store);
  if (sync == null) {
    sync = {
      pulled: new Set(),
      empty: new Set(),
      last: Promise.resolve(),
      next: null,
      erased: 0,
    };
    syncs.set(store, sync);
  }
  return sync;
}

/**
 * Opens the record on any page: whose it is, then the account's copy. The arrival comes before `setOwner`, and both
 * before anything is sent. A page can be one the browser kept from before its person signed out, so before the record
 * changes hands the server is asked whether this account is the one signed in. Signed out it asks nothing.
 */
export async function openKeys(
  account: KeysAccount | null,
  store: KeysStore,
): Promise<KeysSyncResult> {
  const owner = account?.id ?? null;
  try {
    for (const [id, shown] of eraseMarks.list())
      await eraseKeys(id, store, shown);
    if (owner != null) {
      await store.load();
      if (
        store.getSnapshot().owner !== owner &&
        (await getPage(owner, keysPacks[0], undefined, waitMs)) === "refused"
      ) {
        return "refused";
      }
    }
    keysAgreement.arrived(account);
    await store.setOwner(owner);
  } catch {
    return "unavailable"; // The browser's storage failed, and nothing is sent for a record that is nobody's.
  }
  return syncKeys(owner, store);
}

/**
 * Sends what the account does not have, and, once a page, reads what it has. Nothing is contacted while signed out,
 * and no keystroke is sent before the person has agreed to the sentence that names them. It never throws. A call made
 * while another is at work waits for it and then sends what is new.
 */
export function syncKeys(
  accountId: string | null,
  store: KeysStore,
): Promise<KeysSyncResult> {
  if (accountId == null) return Promise.resolve("signed-out");
  const sync = syncOf(store);
  if (sync.next?.owner === accountId) return sync.next.done;
  const done = sync.last.then(async (): Promise<KeysSyncResult> => {
    if (sync.next?.done === done) sync.next = null;
    try {
      return await run(accountId, store, sync);
    } catch {
      return "unavailable"; // The browser's storage failed.
    }
  });
  sync.next = { owner: accountId, done };
  sync.last = done;
  return done;
}

async function run(
  accountId: string,
  store: KeysStore,
  sync: Sync,
): Promise<KeysSyncResult> {
  if (!keysAgreement.has(accountId)) {
    const agreed = await holdsKeys(accountId, sync);
    if (agreed === "refused") return "refused";
    if (!agreed) return "consent-required";
    keysAgreement.give(accountId);
  }
  let pulled: KeysSyncResult = "synced";
  if (!sync.pulled.has(accountId)) {
    pulled = await pull(accountId, store, sync);
    if (pulled === "refused") return pulled;
    if (pulled === "synced") sync.pulled.add(accountId);
  }
  // The agreement can be news to this page, from another browser or another tab. The server has said on this page that
  // the account is signed in, so what was held for it is its own now.
  if (pulled === "synced" && store.getSnapshot().owner === accountId) {
    await store.setOwner(accountId);
  }
  const sent = await push(accountId, store);
  return sent === "synced" ? pulled : sent;
}

/** Whether the account has keystrokes already: only someone who agreed, in another browser, can have sent them. */
async function holdsKeys(
  accountId: string,
  sync: Sync,
): Promise<boolean | "refused"> {
  if (sync.empty.has(accountId)) return false;
  for (const pack of keysPacks) {
    const page = await getPage(accountId, pack);
    if (page === "refused") return page;
    if (page == null || page === "malformed") return false; // Not known: asking once more is the safe side.
    if (page.rows.length > 0) return true;
  }
  sync.empty.add(accountId);
  return false;
}

async function pull(
  accountId: string,
  store: KeysStore,
  sync: Sync,
): Promise<KeysSyncResult> {
  const { erased } = sync;
  const now = Date.now();
  for (const pack of keysPacks) {
    const mark = pulledMarks.get(accountId, pack);
    const { owner, records, temporary } = store.getSnapshot();
    const age = now - (mark?.full ?? 0);
    const resumes =
      mark != null &&
      age >= 0 &&
      age < fullPullMs &&
      !temporary &&
      owner === accountId &&
      records.some((row) => row.pack === pack); // The browser still has what was read before.
    let after = resumes ? mark.after : undefined;
    let full = resumes ? mark.full : now;
    for (;;) {
      const page = await getPage(accountId, pack, after);
      if (page === "refused") return page;
      if (page === "malformed" && after != null) {
        // A place this server does not know: read from the start.
        after = undefined;
        full = now;
        pulledMarks.remove(accountId, pack);
        continue;
      }
      if (page == null || page === "malformed") return "unavailable";
      if (sync.erased !== erased) return "unavailable";
      if (page.rows.length > 0) await store.merge(accountId, page.rows);
      if (page.next == null || page.next === after) break;
      after = page.next;
    }
    if (after != null && store.getSnapshot().owner === accountId) {
      pulledMarks.set(accountId, pack, { after, full });
    }
  }
  return "synced";
}

/** The one place a keystroke leaves the browser. */
async function push(
  accountId: string,
  store: KeysStore,
): Promise<KeysSyncResult> {
  const finishes = new Map<string, TypedVerse>();
  const rows = [];
  for (const verse of await store.unsent(accountId)) {
    const row = compact(verse);
    // One entry out of shape and the server refuses its whole batch, so such a one stays here.
    if (row == null) continue;
    rows.push(row);
    finishes.set(rowKey(row), verse);
  }
  for (const batch of batches(rows)) {
    if (!keysAgreement.has(accountId)) return "consent-required"; // The account was deleted meanwhile.
    const answer = await putBatch(accountId, batch);
    if (answer === "refused") return answer;
    if (answer == null || answer === "malformed") return "unavailable";
    await store.markSent(
      accountId,
      batch.rows.map((row) => finishes.get(rowKey(row))!),
      answer,
    );
  }
  return "synced";
}

const rowKey = (row: Omit<TypedVerse, "keys">) =>
  [row.pack, row.book, row.chapter, row.verse, row.finishedAt].join(" ");

function compact(verse: TypedVerse) {
  try {
    const row = compactVerse(verse);
    return typedVerse(row) == null ? null : row;
  } catch {
    return null;
  }
}

/**
 * The person read the sentence that names keystrokes and agreed. What was typed signed out and held for them becomes
 * theirs and is sent in this same call, also when the page has not finished opening the record.
 */
export async function agreeToKeys(
  accountId: string,
  store: KeysStore,
): Promise<KeysSyncResult> {
  keysAgreement.give(accountId);
  const result = await openKeys({ id: accountId }, store);
  // Where the browser's storage fails, verses can be held there that this page could not move.
  return result === "synced" && store.getSnapshot().temporary
    ? "unavailable"
    : result;
}

/**
 * Before a sign-out: sends what there is, also what another tab typed and did not send, and says what the account still
 * does not have. Nothing is erased.
 */
export async function settleKeys(
  accountId: string,
  store: KeysLedger,
): Promise<"sent" | "refused" | KeysMissing> {
  await store.missing(accountId); // It brings the other tabs' verses into this view.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    syncKeys(accountId, store),
    new Promise<null>((resolve) => {
      timer = setTimeout(resolve, waitMs, null);
    }),
  ]);
  clearTimeout(timer);
  if (result === "refused") return result;
  const missing = await store.missing(accountId);
  return missingTotal(missing) > 0 ? missing : "sent";
}

/**
 * Takes the account's record out of this browser, after a sign-out or once the account is deleted. `shown` is how many
 * verses the person was told would be lost. If there are more, nothing is erased, now or later, and the answer says what
 * they are. False when the browser did not let us; it is tried again when a page next opens the record.
 */
export async function eraseKeys(
  accountId: string,
  store: KeysStore,
  shown = 0,
): Promise<boolean | KeysMissing> {
  const sync = syncOf(store);
  sync.erased++;
  sync.pulled.delete(accountId);
  sync.empty.delete(accountId);
  for (const pack of keysPacks) pulledMarks.remove(accountId, pack);
  eraseMarks.add(accountId, shown);
  let missing: KeysMissing | null = null;
  try {
    await store.clear(accountId, shown);
  } catch (error: unknown) {
    if (!(error instanceof KeysNotErased)) return false;
    ({ missing } = error);
  }
  eraseMarks.remove(accountId);
  return missing ?? true;
}
