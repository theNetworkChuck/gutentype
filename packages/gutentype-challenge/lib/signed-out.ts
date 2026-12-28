import { IdbDays } from "./daily/local.ts";
import { pageStorage, storage } from "./daily/storage.ts";
import { browserErasures, type Erasures } from "./days/erasures.ts";

/**
 * Takes the days of whoever was signed in here out of this browser, for a page that knows they signed out without
 * `daysStore.leave`: by opening the sign-out address. The days typed without an account stay. Answers with the
 * accounts; one that the browser would not erase stays noted, and is erased as the next page loads.
 */
export async function eraseSignedOut(
  factory: IDBFactory | null = storage(),
  erasures: Erasures = browserErasures(),
): Promise<readonly string[]> {
  // The account is still the owner until a page without a session has read the days, and hidden after that.
  const ids = await pageStorage(factory).run("readonly", null, (data) =>
    [data.owner, data.saved?.owner].filter((id) => id != null),
  );
  const local = new IdbDays(factory);
  for (const id of ids) {
    erasures.add(id);
    await local.erase(id, () => erasures.list().includes(id));
    if (!(await local.read()).temporary) erasures.remove(id);
  }
  return ids;
}
