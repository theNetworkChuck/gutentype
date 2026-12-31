import { deepEqual, equal, match } from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { accountHeader } from "@gutentype/content";
import { Level, Logger, type Message } from "@keybr/logger";
import { findUser, kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();
const app = () => startApp(context.get(Application, kMain));
const keys = "/_/gutentype/keys";
const score = "/_/gutentype/score";
const name = "/_/gutentype/name";

test("ISC-167: all five account routes refuse signed-out and stale pages before parsing a body", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  const check = async (expected: number, id?: string) => {
    for (const call of [
      request.GET(keys + "?pack=bsb"),
      request.PUT(keys),
      request.GET(score),
      request.PUT(name),
      request.DELETE(name),
    ]) {
      const response = await (
        id == null ? call : call.header(accountHeader, id)
      ).send();
      equal(response.status, expected);
      match(String(response.headers.get("Cache-Control")), /no-store/);
    }
  };
  await check(403, user.toDetails().id);
  await request.become(user.id!);
  await check(409);
  await request.become((await findUser("user2@keybr.com")).id!);
  await check(409, user.toDetails().id);
});

test("ISC-162, ISC-167: a new account has no Read keys, score or place", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const get = async (path: string) =>
    request.GET(path).header(accountHeader, user.toDetails().id).send();
  for (const pack of ["bsb", "kjv"]) {
    const response = await get(keys + "?pack=" + pack);
    equal(response.status, 200);
    equal(response.headers.get("Cache-Control"), "no-store");
    deepEqual(await response.body.json(), { rows: [], next: null });
  }
  equal((await get(keys + "?pack=unknown")).status, 400);
  const response = await get(score);
  equal(response.status, 200);
  equal(response.headers.get("Cache-Control"), "no-store");
  deepEqual(await response.body.json(), {
    score: null,
    best: null,
    keyboardVerses: 0,
    name: null,
    place: null,
    ranked: 0,
  });
});

test("ISC-164, ISC-166: a signed-out viewer has no neighbours or listed name", async () => {
  const board = await app().GET("/_/gutentype/leaderboard").send();
  equal(board.status, 200);
  equal(board.headers.has("Set-Cookie"), false);
  deepEqual(await board.body.json(), { top: [], around: [], you: null });
});

test("ISC-179: below 20 ranked accounts the spread is a 204 with no body", async () => {
  const spread = await app().GET("/_/gutentype/spread").send();
  equal(spread.status, 204);
  equal(spread.headers.has("Set-Cookie"), false);
  equal(await spread.body.text(), "");
});

test("ISC-167, ISC-172: a keys batch gets one empty 204 for the whole batch", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const response = await request
    .PUT(keys)
    .header(accountHeader, user.toDetails().id)
    .send({ pack: "bsb", rows: [] });
  equal(response.status, 204);
  equal(response.headers.get("Cache-Control"), "no-store");
  equal(await response.body.text(), "");
});

test("ISC-165, ISC-166: setting a name returns only that name and removal returns null", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const id = user.toDetails().id;
  const saved = await request
    .PUT(name)
    .header(accountHeader, id)
    .send({ name: "Paper Boat" });
  equal(saved.status, 200);
  equal(saved.headers.get("Cache-Control"), "no-store");
  deepEqual(await saved.body.json(), { name: "Paper Boat" });
  const removed = await request.DELETE(name).header(accountHeader, id).send();
  equal(removed.status, 200);
  equal(removed.headers.get("Cache-Control"), "no-store");
  deepEqual(await removed.body.json(), { name: null });
});

test("ISC-165: a non-text name gets a plain reason directly in the 400 body", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const response = await request
    .PUT(name)
    .header(accountHeader, user.toDetails().id)
    .send({ name: 42 });
  equal(response.status, 400);
  equal(response.headers.get("Cache-Control"), "no-store");
  deepEqual(await response.body.json(), { reason: "Enter a display name." });
});

// A server that waits for the rest of a body over the limit never answers: the timeout makes that a failure.
test(
  "ISC-165, ISC-167: upload limits apply before parsing and failed uploads stay private",
  {
    timeout: 30_000,
  },
  async () => {
    const request = app();
    const user = await findUser("user1@keybr.com");
    await request.become(user.id!);
    const messages: Message[] = [];
    Logger.configure({
      level: Level.DEBUG,
      transports: [{ append: (message) => messages.push(message) }],
    });
    const put = (path: string) =>
      request
        .PUT(path)
        .header(accountHeader, user.toDetails().id)
        .header("Content-Type", "application/json");
    const broken = '{"rows":["private-fixture"';
    // The server refuses by the length alone and closes the connection. A client still sending then can get a write
    // error (EPIPE) in place of the answer, so this one gives the length, sends the start of the body, and waits.
    const sendStart = async (path: string, length: number) => {
      const body = new Readable({ read() {} });
      body.push(broken);
      try {
        return await put(path).header("Content-Length", length).send(body);
      } finally {
        body.destroy();
      }
    };
    for (const [path, limit] of [
      [keys, 4 * 1024 * 1024],
      [name, 1024],
    ] as const) {
      equal((await sendStart(path, limit + 1)).status, 413);
      equal((await put(path).send(broken.padEnd(limit))).status, 400);
    }
    equal(JSON.stringify(messages).includes("private-fixture"), false);
  },
);
