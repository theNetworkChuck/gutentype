import { test } from "node:test";
import { deepEqual, rejects } from "rich-assert";
import { Page } from "./browser.ts";

/** A page in a browser that does what it is asked to only when told so. */
function makePage() {
  const calls: {
    method: string;
    answer: (result: any, error?: any) => void;
  }[] = [];
  const connection = {
    call: (method: string) =>
      new Promise((resolve, reject) => {
        calls.push({
          method,
          answer: (result, error) => (error ? reject(error) : resolve(result)),
        });
      }),
    listen: () => () => {},
  };
  return { page: new Page(connection as any, "s", "c"), calls };
}

for (const [name, open] of [
  ["goTo", (page: Page) => page.goTo("http://localhost/")],
  ["reload", (page: Page) => page.reload()],
] as const) {
  test(`${name} a page that never answers fails, and nothing else does`, async ({
    mock,
  }) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const { page, calls } = makePage();
    const failed = rejects(() => open(page), /did not happen in 30 seconds/);
    mock.timers.tick(30_000);
    // An unhandled rejection would be thrown here, and fail the test.
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    // The call's own time is up later.
    calls[0].answer(null, new Error("no answer in 60000 ms"));
    await failed;
    await new Promise((resolve) => setImmediate(resolve));
    deepEqual(calls.length, 1);
  });
}

test("goTo says at once why a page could not be opened", async ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { page, calls } = makePage();
  const failed = rejects(
    () => page.goTo("http://localhost/"),
    /localhost\/: net::ERR_CONNECTION_REFUSED/,
  );
  calls[0].answer({ errorText: "net::ERR_CONNECTION_REFUSED" });
  await failed;
  mock.timers.tick(30_000); // Nobody waits for the load event any more.
  await new Promise((resolve) => setImmediate(resolve));
});
