/*
 * Swapped in for Keybr's keybr-themes/lib/themes/themes.ts: Night and Kraft are the only looks and Night is the one a
 * first visit gets (ISC-95). Anything else a browser saved, Keybr's own names and `custom` included, reads as Night.
 */

export type Theme = {
  readonly id: string;
  readonly name: string;
};

export class ThemeList implements Iterable<Theme> {
  static readonly displayName = "GutentypeInkThemeList";

  readonly #themes: readonly Theme[];

  constructor(themes: readonly Theme[]) {
    this.#themes = [...themes];
  }

  [Symbol.iterator](): IterableIterator<Theme> {
    return this.#themes[Symbol.iterator]();
  }

  get default(): Theme {
    return this.#themes[0];
  }

  find(id: string): Theme {
    return this.#themes.find((item) => item.id === id) ?? this.#themes[0];
  }
}

export const COLORS = new ThemeList([
  { id: "night", name: "Night" },
  { id: "kraft", name: "Kraft" },
]);

/** One site font set, under an id none of Keybr's `html[data-font]` rules names. */
export const FONTS = new ThemeList([{ id: "ink", name: "Ink" }]);
