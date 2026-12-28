import { type ReactNode, useLayoutEffect, useRef } from "react";

/**
 * The page the server sent, kept on the screen while the app loads what it needs to draw its own. The nodes are the
 * server's own ones, taken before React empties the root, and put back before the browser paints.
 */
export function ServerPage({
  nodes,
}: {
  readonly nodes: readonly Node[];
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current!.append(...nodes);
  }, [nodes]);
  return <div ref={ref} style={{ display: "contents" }} />;
}
