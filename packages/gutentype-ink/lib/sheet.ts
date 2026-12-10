import { readFileSync } from "node:fs";

/*
 * Test helper: what the ink stylesheets say, read from disk (the test environment loads a .less file as class names
 * only).
 */

export type Skin = "night" | "kraft";
export type Surface = Skin | "screen";
export type Declarations = Map<string, string>;

/** Every top-level `selectors { name: value; … }` block of a stylesheet, nested blocks left out. */
function blocks(file: string): [selectors: string[], body: Declarations][] {
  const less = readFileSync(
    new URL(`./styles/${file}`, import.meta.url),
    "utf-8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");
  return [...less.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [
    sel.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
    new Map(
      body
        .split(";")
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((line) => {
          const at = line.indexOf(":");
          return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        }),
    ),
  ]);
}

const all = [...blocks("tokens.less"), ...blocks("keybr.less")];

const kraft = ':root[data-color="kraft"]';

function collect(...selectors: string[]): Declarations {
  const out: Declarations = new Map();
  for (const selector of selectors) {
    for (const [sels, body] of all) {
      if (sels.includes(selector)) {
        for (const [name, value] of body) {
          out.set(name, value);
        }
      }
    }
  }
  return out;
}

/** The declarations in one block alone, as the fixture lists them. */
export function tokenBlock(surface: Surface): Declarations {
  const selector = { night: ":root", kraft, screen: ".gt-screen" }[surface];
  const found = blocks("tokens.less").find(([sels]) => sels.includes(selector));
  if (found == null) {
    throw new Error(`tokens.less has no ${selector} block`);
  }
  return found[1];
}

/** Everything in force on the page itself, or on a dark screen in that skin. */
export function inForce(skin: Skin, screen = false): Declarations {
  const page = collect(":root", ...(skin === "kraft" ? [kraft] : []));
  if (!screen) {
    return page;
  }
  return new Map([
    ...page,
    ...collect(
      ".gt-screen",
      ".ink-typing-colors()",
      ...(skin === "kraft" ? [`${kraft} .gt-screen`] : []),
    ),
  ]);
}

/**
 * A value with its `var()`s followed to the end. `outer` is what a name that the screen restates in terms of itself was
 * before (`--outer-edge` is read on the page, not on the screen).
 */
export function resolve(value: string, scope: Declarations): string {
  let out = value;
  for (let i = 0; i < 20 && out.includes("var("); i++) {
    out = out.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g, (_, name, or) => {
      const next = scope.get(name) ?? or;
      if (next == null) {
        throw new Error(`Nothing sets ${name}`);
      }
      return next;
    });
  }
  return out;
}

/** The same value whatever the spaces, the case and the leading zeros. */
export function plain(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/(^|[^\d])0\./g, "$1.");
}

type Rgb = readonly [number, number, number];

function hex(value: string): Rgb {
  const m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value);
  if (m == null) {
    throw new Error(`Not a hex color: ${value}`);
  }
  const s = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as any;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of one token on another. */
export function contrast(
  text: string,
  ground: string,
  scope: Declarations,
): number {
  const [a, b] = [text, ground].map((name) =>
    luminance(hex(resolve(`var(${name})`, scope))),
  );
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
