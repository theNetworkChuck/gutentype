import { type ReactNode } from "react";
import { type RowProps } from "./coach.ts";
import { CoachRow } from "./CoachRow.tsx";

export function RowImproving({ open, onToggle }: RowProps): ReactNode {
  return (
    <CoachRow
      row="chart"
      line="Nothing to show yet."
      open={open}
      onToggle={onToggle}
    >
      <p>Nothing to show yet.</p>
    </CoachRow>
  );
}
