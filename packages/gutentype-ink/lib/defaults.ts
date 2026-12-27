import { Settings } from "@keybr/settings";
import {
  CaretMovementStyle,
  CaretShapeStyle,
  Font,
  textDisplayProps,
  WhitespaceStyle,
} from "@keybr/textinput";

/*
 * A jumping block, plain spaces and the swapped face list's IBM Plex Mono.
 * Settings reads these only for choices the person has not saved.
 */
Settings.addDefaults(
  new Settings()
    .set(textDisplayProps.font, Font.default)
    .set(textDisplayProps.caretShapeStyle, CaretShapeStyle.Block)
    .set(textDisplayProps.caretMovementStyle, CaretMovementStyle.Jumping)
    .set(textDisplayProps.whitespaceStyle, WhitespaceStyle.Space),
);
