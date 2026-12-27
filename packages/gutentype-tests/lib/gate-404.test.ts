/*
 * Narrow gate.ts 404 handling (Findings 1 & 2):
 * Only unmatched GET or HEAD requests that explicitly accept `text/html` receive the HTML ErrorPage,
 * rendered directly without passing through ErrorHandler's exception logger, and carrying
 * `Cache-Control: private, no-store`. Everything else (POST, missing Accept, `Accept: *\/*`,
 * `Accept: application/json`) falls through to Fastr's plain-text 404.
 * Cookie-dependent error pages from switched-off or downstream-404 routes also carry `Cache-Control: private, no-store`.
 */
import { equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { kMain, startApp, TestContext } from "./server-harness.ts";

const context = new TestContext();

function themeCookie(colorId: string): string {
  return `prefs=${encodeURIComponent(JSON.stringify({ color: colorId }))}`;
}

test("GET /nope with Accept: text/html returns 404 HTML ErrorPage with theme cookie and Cache-Control: private, no-store", async () => {
  const request = startApp(context.get(Application, kMain));

  const resDefault = await request
    .GET("/nope")
    .header("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8")
    .send();
  equal(resDefault.status, 404);
  match(resDefault.headers.get("Content-Type") ?? "", /text\/html/i);
  equal(resDefault.headers.get("Cache-Control"), "private, no-store");
  const htmlDefault = await resDefault.body.text();
  match(htmlDefault, /404 - Not Found/);
  match(htmlDefault, /Start over/);
  const defaultColor = htmlDefault.match(/data-color="([^"]+)"/)?.[1];
  ok(defaultColor != null, "expected data-color attribute on 404 html");

  const altColor = defaultColor === "night" ? "kraft" : "dark";
  const resAlt = await request
    .GET("/nope")
    .header("Accept", "text/html")
    .header("Cookie", themeCookie(altColor))
    .send();
  equal(resAlt.status, 404);
  match(resAlt.headers.get("Content-Type") ?? "", /text\/html/i);
  equal(resAlt.headers.get("Cache-Control"), "private, no-store");
  const htmlAlt = await resAlt.body.text();
  match(htmlAlt, new RegExp(`data-color="${altColor}"`));
});

test("HEAD /nope with Accept: text/html returns 404 text/html with Cache-Control: private, no-store and empty body", async () => {
  const request = startApp(context.get(Application, kMain));
  const res = await request.HEAD("/nope").header("Accept", "text/html").send();
  equal(res.status, 404);
  match(res.headers.get("Content-Type") ?? "", /text\/html/i);
  equal(res.headers.get("Cache-Control"), "private, no-store");
  const body = await res.body.text();
  equal(body, "");
});

test("GET /nope with Accept: */* falls through to plain-text 404", async () => {
  const request = startApp(context.get(Application, kMain));
  const res = await request.GET("/nope").header("Accept", "*/*").send();
  equal(res.status, 404);
  match(res.headers.get("Content-Type") ?? "", /text\/plain/i);
  const body = await res.body.text();
  ok(!body.includes("<!DOCTYPE html>"), body);
});

test("GET /nope with no Accept header falls through to plain-text 404", async () => {
  const request = startApp(context.get(Application, kMain));
  const res = await request.GET("/nope").send();
  equal(res.status, 404);
  match(res.headers.get("Content-Type") ?? "", /text\/plain/i);
  const body = await res.body.text();
  ok(!body.includes("<!DOCTYPE html>"), body);
});

test("GET /nope with Accept: application/json falls through to plain-text 404", async () => {
  const request = startApp(context.get(Application, kMain));
  const res = await request
    .GET("/nope")
    .header("Accept", "application/json")
    .send();
  equal(res.status, 404);
  match(res.headers.get("Content-Type") ?? "", /text\/plain/i);
  const body = await res.body.text();
  ok(!body.includes("<!DOCTYPE html>"), body);
});

test("POST /nope with Accept: text/html falls through to plain-text 404", async () => {
  const request = startApp(context.get(Application, kMain));
  const res = await request.POST("/nope").header("Accept", "text/html").send();
  equal(res.status, 404);
  match(res.headers.get("Content-Type") ?? "", /text\/plain/i);
  const body = await res.body.text();
  ok(!body.includes("<!DOCTYPE html>"), body);
});

test("GET /read/nope and GET /multiplayer return 404 with Cache-Control: private, no-store", async () => {
  const request = startApp(context.get(Application, kMain));

  const readNope = await request
    .GET("/read/nope")
    .header("Accept", "text/html")
    .send();
  equal(readNope.status, 404);
  equal(readNope.headers.get("Cache-Control"), "private, no-store");
  await readNope.body.text();

  const multiplayer = await request
    .GET("/multiplayer")
    .header("Accept", "text/html")
    .send();
  equal(multiplayer.status, 404);
  equal(multiplayer.headers.get("Cache-Control"), "private, no-store");
  await multiplayer.body.text();
});

test("GET /nope from a caller that refuses text/html falls through to plain-text 404", async () => {
  const request = startApp(context.get(Application, kMain));
  for (const accept of [
    "text/html;q=0",
    "text/html; q=0.000, */*",
    "application/json, TEXT/HTML ; Q=0",
    // Another type that has the same letters in it.
    "text/html;q=0, text/html+foo",
    "text/html;q=0, x-text/html",
    "text/html+foo",
    "application/xhtml+xml, text/html-sandboxed",
    'text/plain;of="text/html"',
    'text/plain;of="a, text/html"',
    // Another kind of HTML than the one there is.
    "text/html;q=0, text/html;level=1",
    "text/html;level=1",
    "text/html;level=1;q=0.5, */*",
    "text/html;charset=utf-8",
    'text/html;of=";q=1"',
    'text/plain;of="a, text/html, b"',
    'text/plain;of="a, text/html',
    "text/html;q=",
    "text/html;q=.",
    "text/html;q=high",
    // A weight is 0 to 1, with three decimals at most.
    "text/html;q=0.0.0, application/json",
    "text/html;q=0.5.1",
    "text/html;q=1.0.0",
    "text/html;q=1.001",
    "text/html;q=2",
    "text/html;q=10",
    "text/html;q=00.5",
    "text/html;q=0.0001",
    "text/html;q=0.",
  ]) {
    const res = await request.GET("/nope").header("Accept", accept).send();
    equal(res.status, 404);
    match(res.headers.get("Content-Type") ?? "", /text\/plain/i, accept);
    const body = await res.body.text();
    ok(!body.includes("<!DOCTYPE html>"), body);
  }
});

test("GET /nope from a caller that would rather not have text/html still gets the page", async () => {
  const request = startApp(context.get(Application, kMain));
  for (const accept of [
    "text/html;q=0.1",
    "text/html;q=0.001, text/plain",
    "text/plain;q=0, text/html",
    "text/html ; Q = 1.000",
    "text/html;q=1",
    "text/html;q=1.",
    "text/html;q=0.999",
    "text/plain ,Text/Html",
    'text/plain;of="a, b", text/html',
    "text/html;level=1;q=0, text/html",
  ]) {
    const res = await request.GET("/nope").header("Accept", accept).send();
    equal(res.status, 404);
    match(res.headers.get("Content-Type") ?? "", /text\/html/i, accept);
    await res.body.text();
  }
});
