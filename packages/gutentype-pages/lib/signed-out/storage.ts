import { accountHeader } from "@gutentype/content";
import { request } from "@keybr/request";
import { type Result } from "@keybr/result";
import { type ResultStorage } from "@keybr/result-loader/lib/internal/types.ts";
import { Settings, type SettingsStorage } from "@keybr/settings";
import { ObjectStorage } from "@keybr/settings-loader/lib/internal/objectstore.ts";

/**
 * Swapped in for Keybr's `keybr-settings-loader/lib/internal/storage.ts` (ISC-111). The first page an account loads
 * hands it the settings this browser had. Keybr's deletes them first and fails for good when the server refuses. Here
 * they go once the account has them, and a page of someone who is signed out goes on with them.
 */
export const replacementMarker = "GutentypeSettingsStorage";

export const STORAGE_KEY = "settings";

/** The server's answer to a page of someone who is no longer signed in. */
export function isSignedOut(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === 403;
}

/** The server's answer to a page of an account when another one is signed in by now (ISC-205). */
function isSomeoneElse(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === 409;
}

export function openSettingsStorage(
  userId: string | null,
  json: unknown | null,
): SettingsStorage & { readonly kind: string } {
  const storage = new ObjectStorage();
  const kept = () => storage.get<Record<string, unknown>>(STORAGE_KEY);
  if (userId == null) {
    return {
      kind: replacementMarker,
      async load() {
        const value = kept();
        const settings = new Settings(value ?? undefined, value == null);
        if (value == null) {
          storage.set(STORAGE_KEY, settings.toJSON());
        }
        return settings;
      },
      async store(settings) {
        storage.set(STORAGE_KEY, settings.toJSON());
        return settings;
      },
    };
  }
  const send = async (settings: Settings) => {
    const response = await request
      .PUT("/_/sync/settings")
      .header(accountHeader, userId)
      .send(settings.toJSON());
    await response.blob(); // Ignore.
  };
  let signedOut = false; // Then the page goes on with this browser's settings, and changes those.
  return {
    kind: replacementMarker,
    async load() {
      if (json != null) {
        return new Settings(json as Record<string, unknown>);
      }
      const value = kept();
      if (value == null) {
        return new Settings();
      }
      const settings = new Settings(value);
      try {
        await send(settings);
        // Another tab may have saved newer ones while these were on their way.
        if (JSON.stringify(kept()) === JSON.stringify(value)) {
          storage.set(STORAGE_KEY, null);
        }
      } catch (err) {
        if (!isSignedOut(err) && !isSomeoneElse(err)) {
          throw err;
        }
        signedOut = true;
      }
      return settings;
    },
    async store(settings) {
      if (signedOut) {
        storage.set(STORAGE_KEY, settings.toJSON());
      } else {
        await send(settings);
      }
      return settings;
    },
  };
}

/** An account's results, until the server says that nobody is signed in: from then on this browser's own. */
export function untilSignedOut(
  account: ResultStorage,
  guest: ResultStorage,
): ResultStorage {
  let storage = account;
  const run = async <T>(step: (storage: ResultStorage) => Promise<T>) => {
    const asked = storage; // Another step may be refused, and go over, while this one is under way.
    try {
      return await step(asked);
    } catch (err) {
      if (asked === guest || !isSignedOut((err as Error).cause)) {
        throw err;
      }
      storage = guest;
      return await step(guest);
    }
  };
  return {
    load: (listener) => run((it) => it.load(listener)),
    append: (results: readonly Result[], listener) =>
      run((it) => it.append(results, listener)),
    clear: () => account.clear(),
  };
}
