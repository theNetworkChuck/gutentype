import { test } from "node:test";
import { render } from "@testing-library/react";
import { equal, isNotNull, isNull } from "rich-assert";
import { WayMark } from "./WayMark.tsx";

test("which way something went has a shape for each way, beside its words", () => {
  for (const [direction, words, sym] of [
    ["up", "up 3.1", "up"],
    ["down", "down 0.4", "down"],
    ["same", "no change", null],
  ] as const) {
    const { container, unmount } = render(
      <WayMark direction={direction}>{words}</WayMark>,
    );
    equal(container.textContent, words);
    isNotNull(container.querySelector("[aria-hidden=true]"));
    const drawn = container.querySelector("[data-sym]");
    if (sym == null) isNull(drawn);
    else equal(drawn!.getAttribute("data-sym"), sym);
    unmount();
  }
});
