import { numberProp, Settings } from "@keybr/settings";
import {
  CaretMovementStyle,
  CaretShapeStyle,
  Font,
  textDisplayProps,
  WhitespaceStyle,
} from "@keybr/textinput";

/*
 * A jumping block, plain spaces and the swapped face list's IBM Plex Mono; and ten minutes as the daily goal, where
 * Keybr's own is thirty (ISC-214).
 * Settings reads these only for choices the person has not saved.
 */
Settings.addDefaults(
  new Settings()
    .set(textDisplayProps.font, Font.default)
    .set(textDisplayProps.caretShapeStyle, CaretShapeStyle.Block)
    .set(textDisplayProps.caretMovementStyle, CaretMovementStyle.Jumping)
    .set(textDisplayProps.whitespaceStyle, WhitespaceStyle.Space)
    .set(numberProp("lesson.dailyGoal", 10, { min: 0, max: 120 }), 10),
);
