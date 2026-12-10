import { Settings } from "@keybr/settings";
import {
  CaretShapeStyle,
  Font,
  textDisplayProps,
  WhitespaceStyle,
} from "@keybr/textinput";

/*
 * What a person who never opened the settings types with: IBM Plex Mono (the swapped face list's default), a block where
 * they are, and a dot for each space. Anything they saved still wins.
 */
Settings.addDefaults(
  new Settings()
    .set(textDisplayProps.font, Font.default)
    .set(textDisplayProps.caretShapeStyle, CaretShapeStyle.Block)
    .set(textDisplayProps.whitespaceStyle, WhitespaceStyle.Bullet),
);
