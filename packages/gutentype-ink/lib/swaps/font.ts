/*
 * Swapped in for Keybr's keybr-textinput/lib/font.ts: IBM Plex Mono joins the typing faces and is the one a person who
 * never picked gets. A saved typing font keeps its id, so it still wins.
 */
import { type Language } from "@keybr/keyboard";
import { Enum, type EnumItem } from "@keybr/lang";
import { FontFace, FONTS_FACES, type Script } from "@keybr/themes";
import { type CSSProperties } from "react";

const plex = (weight: "400" | "500" | "600") =>
  new FontFace("IBM Plex Mono", weight, "normal", ["monospace"], ["latin"]);

const PLEX_MONO_M = plex("500");

export class Font implements EnumItem {
  static readonly displayName = "GutentypeInkFont";

  static readonly ALL = new Enum<Font>(
    ...[plex("400"), PLEX_MONO_M, plex("600"), ...FONTS_FACES].map(
      (fontFace) => new Font(fontFace),
    ),
  );

  static get default() {
    return (
      Font.ALL.find(({ name }) => name === PLEX_MONO_M.name) ?? Font.ALL.at(0)
    );
  }

  static select(language: Language) {
    return new Enum(
      ...Font.ALL.filter((font) => font.scripts.includes(language.script)),
    );
  }

  static find(fonts: Enum<Font>, font: Font) {
    return fonts.has(font) ? font : fonts.at(0);
  }

  readonly id: string;
  readonly name: string;
  readonly scripts: readonly Script[];
  readonly cssProperties: CSSProperties;

  private constructor(fontFace: FontFace) {
    this.id = `${fontFace.family}-${fontFace.weight}-${fontFace.style}`;
    this.name = fontFace.name;
    this.scripts = fontFace.scripts;
    this.cssProperties = Object.freeze({ ...fontFace.cssProperties });
    Object.freeze(this);
  }

  toString() {
    return this.id;
  }

  toJSON() {
    return this.id;
  }
}
