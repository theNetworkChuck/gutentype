import { test } from "node:test";
import { equal, isTrue } from "rich-assert";
import { contrast, inForce, resolve, type Skin } from "./sheet.ts";

/*
 * ISC-85: WCAG AA on every pair of text and ground the kit, the typing screen and Keybr's own parts put together, as
 * tokens. 4.5 to 1 for text; 3 to 1 for large text (24px, or 19px bold), a chart's lines, and an edge that means
 * something.
 */

type Pair = readonly [text: string, ground: string, least: number];

const page: readonly Pair[] = [
  ["--ink", "--paper", 4.5],
  ["--ink", "--card", 4.5],
  ["--ink", "--well", 4.5],
  ["--ink-2", "--paper", 4.5],
  ["--ink-2", "--card", 4.5],
  ["--ink-2", "--well", 4.5],
  ["--ink-2", "--frame", 4.5],
  ["--ink-3", "--paper", 4.5],
  ["--ink-3", "--card", 4.5],
  ["--hud-text", "--paper", 4.5],
  ["--hud-text", "--card", 4.5],
  ["--on-accent", "--accent", 4.5],
  ["--on-accent", "--butter", 4.5],
  ["--on-accent", "--done", 4.5],
  ["--on-dark", "--hot", 4.5],
  ["--paper", "--ink", 4.5],
  ["--accent", "--screen", 4.5],
  ["--screen-text", "--screen", 4.5],
  ["--screen-dim", "--screen", 4.5],
  ["--screen-hi", "--screen", 4.5],
  ["--neon", "--screen", 4.5],
  ["--error", "--paper", 4.5],
  ["--error", "--card", 4.5],
  ["--Value--more__color", "--paper", 4.5],
  ["--Value--less__color", "--paper", 4.5],
  ["--ink", "--slow-key-color", 4.5],
  ["--ink", "--fast-key-color", 4.5],
  ["--ink", "--effort-color", 4.5],
  ["--accent-ink", "--slow-key-color", 3],
  ["--accent-ink", "--fast-key-color", 3],
  // Keybr's own names.
  ["--textinput__color", "--paper", 4.5],
  ["--textinput--special__color", "--paper", 4.5],
  ["--textinput--hit__color", "--paper", 4.5],
  ["--textinput--miss__color", "--paper", 4.5],
  ["--syntax-keyword", "--paper", 4.5],
  ["--syntax-string", "--paper", 4.5],
  ["--syntax-number", "--paper", 4.5],
  ["--syntax-comment", "--paper", 4.5],
  ["--Name-color", "--paper", 4.5],
  ["--Button__color", "--Button__background-color", 4.5],
  ["--MenuItem__color", "--MenuItem__background-color", 4.5],
  [
    "--MenuItem--selected__color",
    "--MenuItem--selected__background-color",
    4.5,
  ],
  ["--TextField__color", "--TextField__background-color", 4.5],
  ["--Popup__color", "--Popup__background-color", 4.5],
  ["--KeyboardKey-symbol__color", "--KeyboardKey-button__color", 4.5],
  [
    "--KeyboardKey-symbol--depressed__color",
    "--KeyboardKey-button--depressed__color",
    4.5,
  ],
  ["--KeyboardKey-symbol__color", "--pinky-zone-color", 4.5],
  ["--KeyboardKey-symbol__color", "--ring-zone-color", 4.5],
  ["--KeyboardKey-symbol--dead__color", "--KeyboardKey-button__color", 4.5],
  [
    "--LessonKey--uncalibrated__color",
    "--LessonKey--uncalibrated__background-color",
    4.5,
  ],
  // Lines and edges.
  ["--edge", "--paper", 3],
  ["--edge", "--card", 3],
  ["--hud", "--paper", 3],
  ["--Chart-speed__color", "--paper", 3],
  ["--Chart-accuracy__color", "--paper", 3],
  ["--Chart-complexity__color", "--paper", 3],
  ["--Chart-threshold__color", "--paper", 3],
  ["--Chart-hist-h__color", "--paper", 3],
  ["--Chart-hist-m__color", "--paper", 3],
  ["--Chart-hist-r__color", "--paper", 3],
  ["--Chart-speed__color", "--card", 3],
  ["--Chart-accuracy__color", "--card", 3],
  ["--Chart-frame__color", "--paper", 3],
];

const screen: readonly Pair[] = [
  ["--ink", "--paper", 4.5],
  ["--ink", "--card", 4.5],
  ["--ink", "--well", 4.5],
  ["--ink-2", "--card", 4.5],
  ["--hud-text", "--paper", 4.5],
  ["--textinput__color", "--screen", 4.5],
  ["--textinput--special__color", "--screen", 4.5],
  ["--textinput--hit__color", "--screen", 4.5],
  ["--textinput--miss__color", "--screen", 4.5],
  ["--textinput--miss__line", "--screen", 3],
  ["--textinput-cursor__color", "--textinput-cursor__background-color", 4.5],
  ["--textinput-cursor__background-color", "--screen", 3],
  ["--syntax-keyword", "--screen", 4.5],
  ["--syntax-string", "--screen", 4.5],
  ["--syntax-number", "--screen", 4.5],
  ["--syntax-comment", "--screen", 4.5],
  ["--error", "--screen", 4.5],
];

for (const skin of ["night", "kraft"] as const) {
  test(`${skin}: the typing line uses the quiet ink and light cursor`, () => {
    const scope = inForce(skin, true);
    const color = (name: string) => resolve(`var(${name})`, scope);
    equal(color("--textinput__color"), color("--screen-hi"));
    equal(color("--textinput--hit__color"), color("--syntax-comment"));
    equal(color("--textinput--miss__color"), color("--syntax-comment"));
    equal(color("--textinput--miss__line"), color("--screen-text"));
    equal(color("--textinput-cursor__background-color"), color("--screen-hi"));
    equal(color("--textinput-cursor__color"), color("--on-accent"));
  });

  test(`${skin}: text and lines read against their ground (ISC-85)`, () => {
    check(skin, page, false);
    check(skin, screen, true);
  });
}

function check(skin: Skin, pairs: readonly Pair[], onScreen: boolean) {
  const scope = inForce(skin, onScreen);
  for (const [text, ground, least] of pairs) {
    const ratio = contrast(text, ground, scope);
    if (process.env.INK_CONTRAST != null) {
      console.log(
        `${skin}${onScreen ? " screen" : ""}\t${text}\t${ground}\t${ratio.toFixed(2)}\t${least}`,
      );
    }
    isTrue(
      process.env.INK_CONTRAST != null || ratio >= least,
      `${skin}${onScreen ? " screen" : ""}: ${text} on ${ground} is ${ratio.toFixed(2)}, wants ${least}`,
    );
  }
}
