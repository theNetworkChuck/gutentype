import { type LearnRow } from "@gutentype/content";
import { type ReactNode } from "react";
import * as styles from "./Coach.module.less";

const names: Readonly<Record<LearnRow, string>> = {
  now: "How you’re doing",
  chart: "How you’re improving",
  work: "What to work on",
  ways: "Ways to improve",
};

/**
 * One of the four rows: its name, one line that says the most of it, and the rest when it is open. What is inside is
 * not on the page until then, so what takes time to work out belongs in a component of its own among the children.
 */
export function CoachRow({
  row,
  line,
  open,
  onToggle,
  children,
}: {
  readonly row: LearnRow;
  readonly line: ReactNode;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <details id={row} className={styles.row} data-row={row} open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault(); // The address says which row is open, not the browser.
          onToggle();
        }}
      >
        <h2>{names[row]}</h2>
        <span>{line}</span>
      </summary>
      {open && <div className={styles.inside}>{children}</div>}
    </details>
  );
}
