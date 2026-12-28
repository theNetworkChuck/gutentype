import { IdbDays } from "./daily/local.ts";
import { storage } from "./daily/storage.ts";
import { browserErasures, type Erasures } from "./days/erasures.ts";

/**
 * Takes the days of this account out of this browser, for a page the server has told that its person signed out without
 * `daysStore.leave`: by opening the sign-out address. Any other day stays. False when the browser would not erase them;
 * then the account stays noted, and they are erased as the next page loads.
 */
export async function eraseSignedOut(
  accountId: string,
  factory: IDBFactory | null = storage(),
  erasures: Erasures = browserErasures(),
): Promise<boolean> {
  erasures.add(accountId);
  const local = new IdbDays(factory);
  const erased = await local.erase(accountId, () =>
    erasures.list().includes(accountId),
  );
  if (!(await local.read()).temporary) erasures.remove(accountId);
  return erased;
}
