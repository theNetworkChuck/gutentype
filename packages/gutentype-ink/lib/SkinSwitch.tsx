import { type ReactNode } from "react";
import { TwoWay } from "./parts.tsx";
import { useSkin } from "./skin.ts";

export function SkinSwitch(): ReactNode {
  const [skin, setSkin] = useSkin();
  return (
    <TwoWay
      label="Skin"
      options={[
        ["night", "Night"],
        ["kraft", "Kraft"],
      ]}
      value={skin}
      onSelect={setSkin}
    />
  );
}
