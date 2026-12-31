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

test("a named key goes down and up and types nothing", async () => {
  const sent: unknown[] = [];
  const connection = {
    call: async (method: string, params: unknown) => {
      sent.push([method, params]);
      return {};
    },
  };
  await new Page(connection as any, "s", "c").pressNamed("ArrowLeft");
  const key = {
    key: "ArrowLeft",
    code: "ArrowLeft",
    windowsVirtualKeyCode: 37,
  };
  deepEqual(sent, [
    ["Input.dispatchKeyEvent", { ...key, type: "rawKeyDown" }],
    ["Input.dispatchKeyEvent", { ...key, type: "keyUp" }],
  ]);
});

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

for (const answer of [
  { frameId: "f", loaderId: "l", isDownload: true },
  {
    frameId: "f",
    loaderId: "l",
    isDownload: true,
    errorText: "net::ERR_ABORTED",
  },
  { frameId: "f", isDownload: true },
]) {
  test(`goTo a download fails and says so: ${JSON.stringify(answer)}`, async ({
    mock,
  }) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const { page, calls } = makePage();
    const failed = rejects(
      () => page.goTo("http://localhost/file.zip"),
      /localhost\/file\.zip: the browser downloaded it instead of opening a page/,
    );
    calls[0].answer(answer);
    await new Promise((resolve) => setImmediate(resolve));
    calls[1]?.answer({ result: { value: true } }); // What it asked the page before it.
    mock.timers.tick(30_000);
    await failed;
    deepEqual(calls.length, 1);
  });
}

test("goTo another place in the same page waits for no load", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { page, calls } = makePage();
  const going = page.goTo("http://localhost/#there");
  calls[0].answer({ frameId: "f" }); // No `loaderId`: the browser loads nothing.
  await new Promise((resolve) => setImmediate(resolve));
  deepEqual(
    calls.map(({ method }) => method),
    ["Page.navigate", "Runtime.evaluate"],
  );
  calls[1].answer({ result: { value: true } });
  await going;
  mock.timers.tick(30_000);
  await new Promise((resolve) => setImmediate(resolve));
});

for (const [name, open, answer] of [
  [
    "goTo",
    (page: Page) => page.goTo("http://localhost/"),
    { frameId: "f", loaderId: "l" },
  ],
  ["reload", (page: Page) => page.reload(), {}],
] as const) {
  test(`${name} that was answered still waits for the load`, async ({
    mock,
  }) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const { page, calls } = makePage();
    const failed = rejects(() => open(page), /did not happen in 30 seconds/);
    calls[0].answer(answer);
    await new Promise((resolve) => setImmediate(resolve));
    deepEqual(calls.length, 1);
    mock.timers.tick(30_000);
    await failed;
  });
}
