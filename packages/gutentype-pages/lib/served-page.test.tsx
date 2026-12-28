/* The front page is never blank while the app takes it over from the server. */
import { test } from "node:test";
import { act } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";
import { equal, isNull } from "rich-assert";
import { servedPage } from "./served-page.tsx";

test("the server's page stays through every loader until the app has something to draw", () => {
  const root = document.createElement("div");
  root.innerHTML = "<h1>Type the whole Bible</h1><p>words</p>";
  const heading = root.firstElementChild;
  const next: (() => void)[] = [];
  function Loader({
    fallback,
    children,
  }: {
    readonly fallback: ReactNode;
    readonly children: ReactNode;
  }) {
    const [ready, setReady] = useState(false);
    next.push(() => {
      setReady(true);
    });
    return ready ? children : fallback;
  }
  const served = servedPage(root);
  const app = createRoot(root);
  act(() => {
    app.render(
      <Loader fallback={served}>
        <Loader key="settings" fallback={served}>
          <h2>The app</h2>
        </Loader>
      </Loader>,
    );
  });
  equal(root.querySelector("h1"), heading, "while the language is read");
  equal(root.textContent, "Type the whole Biblewords");
  act(() => {
    next.at(-1)!();
  });
  equal(root.querySelector("h1"), heading, "while the settings are read");
  act(() => {
    next.at(-1)!();
  });
  equal(root.innerHTML, "<h2>The app</h2>");
  act(() => {
    app.unmount();
  });
});

test("where the server drew nothing there is nothing to keep", () => {
  isNull(servedPage(document.createElement("div")));
});
