import { ContinueLink, useBibleView } from "@gutentype/challenge";
import { readProgress } from "@gutentype/read";
import { type ReactNode } from "react";
import { useActivePack } from "../pack.ts";

/** On to the next verse in Read, where everything Learn says is measured (ISC-158). */
export function ContinueReading(): ReactNode {
  return <ContinueLink view={useBibleView(readProgress, useActivePack())} />;
}
