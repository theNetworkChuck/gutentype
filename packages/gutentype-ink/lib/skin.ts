import { useTheme } from "@keybr/themes";
import { keepEverywhere } from "./skin-cookie.ts";

export type Skin = "night" | "kraft";

/** The look the page is in, and the way to change it. Keybr's own theme switch stores it in the cookie. */
export function useSkin(): readonly [Skin, (skin: Skin) => void] {
  const { color, switchColor } = useTheme();
  return [
    color === "kraft" ? "kraft" : "night",
    (skin) => {
      switchColor(skin);
      keepEverywhere();
    },
  ];
}
