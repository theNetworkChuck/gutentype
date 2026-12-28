import { afterEach, test } from "node:test";
import { act, cleanup } from "@testing-library/react";
import { createRoot } from "react-dom/client";
import { deepEqual, equal, isNull, isTrue } from "rich-assert";
import { ServerPage } from "./index.ts";

afterEach(cleanup);

test("the server's page stays while the app loads one thing after another, then the app's stands alone", async () => {
  const root = document.createElement("div");
  root.innerHTML = "<header>Bar</header><main><h1>Server</h1></main>";
  document.body.append(root);
  const heading = root.querySelector("h1");
  const seen: (string | null | undefined)[] = [];
  const observer = new MutationObserver(() => {
    seen.push(root.querySelector("h1")?.textContent);
  });
  observer.observe(root, { childList: true, subtree: true });

  const server = <ServerPage nodes={[...root.childNodes]} />;
  const app = createRoot(root);
  await act(async () => app.render(server));
  isTrue(root.querySelector("h1") === heading, "the very same page");
  equal(root.textContent, "BarServer");
  await act(async () => app.render(<section>{server}</section>));
  isTrue(root.querySelector("h1") === heading, "and in the next loader");
  equal(root.textContent, "BarServer");
  await act(async () => app.render(<h1>App</h1>));
  equal(root.textContent, "App");
  isNull(root.querySelector("header"));

  observer.disconnect();
  deepEqual([...new Set(seen)], ["Server", "App"], "never without a heading");
  await act(async () => app.unmount());
  root.remove();
});
