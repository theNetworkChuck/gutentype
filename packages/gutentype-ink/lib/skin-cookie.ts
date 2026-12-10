import { ThemePrefs } from "@keybr/themes";

/*
 * Keybr stores the look in a cookie that names no path, so the browser files it under the folder of the page it was
 * chosen on. Every Keybr page is at the top, where that is the whole site; Read's pages are not, and a look chosen on
 * `/read/john/1` would hold under `/read/john` and nowhere else (ISC-87).
 */

const name = ThemePrefs.cookieKey;

/** Every copy of the cookie this page sees. A browser lists the one with the longest path first. */
function copies(): string[] {
  return document.cookie
    .split(/;\s*/)
    .filter((cookie) => cookie.startsWith(`${name}=`))
    .map((cookie) => cookie.slice(name.length + 1));
}

function dropBelowTheTop(): void {
  const parts = window.location.pathname.split("/").filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    const path = `/${parts.slice(0, i).join("/")}`;
    document.cookie = `${name}=; Path=${path}; Max-Age=0`;
  }
}

/** Right after Keybr stores a choice: makes it the choice on every page. */
export function keepEverywhere(): void {
  const [chosen] = copies();
  if (chosen != null) {
    dropBelowTheTop();
    document.cookie = `${name}=${chosen}; Path=/; Max-Age=${100 * 24 * 60 * 60}; SameSite=Lax`;
  }
}

/** An old copy left under one folder answers for that folder alone: drops it, and shows what every other page shows. */
export function dropStrayCopies(): void {
  // The server's own tests load this package too, with no page around it.
  if (typeof document !== "undefined" && copies().length > 1) {
    dropBelowTheTop();
    const [kept] = copies();
    if (kept != null) {
      const { color } = ThemePrefs.deserialize(decodeURIComponent(kept));
      document.documentElement.setAttribute(ThemePrefs.colorAttrName, color);
    }
  }
}
