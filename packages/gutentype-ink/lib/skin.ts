import { useTheme } from "@keybr/themes";

export type Skin = "night" | "kraft";

/** The look the page is in, and the way to change it. Keybr's own theme switch keeps it in the cookie. */
export function useSkin(): readonly [Skin, (skin: Skin) => void] {
  const { color, switchColor } = useTheme();
  return [color === "kraft" ? "kraft" : "night", switchColor];
}
