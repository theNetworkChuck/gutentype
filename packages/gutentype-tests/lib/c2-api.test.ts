import { deepEqual, equal, match } from "node:assert/strict";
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
    place: null,
    ranked: 0,
  });
});

test("ISC-164, ISC-166, ISC-179: the public board is empty without names and no spread is served yet", async () => {
  const request = app();
  const board = await request.GET("/_/gutentype/leaderboard").send();
  equal(board.status, 200);
  equal(board.headers.has("Set-Cookie"), false);
  deepEqual(await board.body.json(), { top: [], near: [] });
  const spread = await request.GET("/_/gutentype/spread").send();
  equal(spread.status, 204);
  equal(spread.headers.has("Set-Cookie"), false);
  equal(await spread.body.text(), "");
});

test("ISC-165, ISC-167: the account can submit a batch, set a name and remove it", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const id = user.toDetails().id;
  const put = async (path: string, body: object) =>
    request.PUT(path).header(accountHeader, id).send(body);
  for (const result of [
    await put(keys, { pack: "bsb", rows: [] }),
    await put(name, { name: "Paper Boat" }),
    await request.DELETE(name).header(accountHeader, id).send(),
  ]) {
    equal(result.status, 204);
    equal(result.headers.get("Cache-Control"), "no-store");
  }
});

test("ISC-165, ISC-167: upload limits apply before parsing and failed uploads stay private", async () => {
  const request = app();
  const user = await findUser("user1@keybr.com");
  await request.become(user.id!);
  const messages: Message[] = [];
  Logger.configure({
    level: Level.DEBUG,
    transports: [{ append: (message) => messages.push(message) }],
  });
  const send = async (path: string, body: string) =>
    request
      .PUT(path)
      .header(accountHeader, user.toDetails().id)
      .header("Content-Type", "application/json")
      .send(body);
  const broken = '{"rows":["private-fixture"';
  for (const [path, limit] of [
    [keys, 4 * 1024 * 1024],
    [name, 1024],
  ] as const) {
    equal((await send(path, broken.padEnd(limit + 1))).status, 413);
    equal((await send(path, broken.padEnd(limit))).status, 400);
  }
  equal(JSON.stringify(messages).includes("private-fixture"), false);
});
