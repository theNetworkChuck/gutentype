import { type ReactNode } from "react";
import {
  type BibleCounterProps,
  type BibleShelfProps,
  type BookMarkLegendProps,
  type ByBookListProps,
  type ContinueLinkProps,
} from "./contract.ts";

export function BibleCounter(_: BibleCounterProps): ReactNode {
  return null;
}

/** The verse a `ContinueLink` sent along, or null. */
export function verseFromState(_: unknown): number | null {
  return null;
}

export function ContinueLink(_: ContinueLinkProps): ReactNode {
  return null;
}

export function BookMarkLegend(_: BookMarkLegendProps): ReactNode {
  return null;
}

export function BibleShelf(_: BibleShelfProps): ReactNode {
  return null;
}

export function ByBookList(_: ByBookListProps): ReactNode {
  return null;
}
