import { test } from "node:test";
import { deepEqual, equal } from "rich-assert";
import { dropStrayCopies, keepEverywhere } from "./skin-cookie.ts";

const seen = () => document.cookie.split("; ").filter(Boolean);

function at(path: string) {
  window.history.replaceState(null, "", path);
}

function clear() {
  for (const path of ["/", "/read", "/read/john"]) {
    document.cookie = `prefs=; Path=${path}; Max-Age=0`;
  }
}

test("a look chosen on a chapter holds on every page (ISC-87)", () => {
  clear();
  at("/read/john/1");
  document.cookie = "prefs=old; Path=/";
  document.cookie = "prefs=new"; // As Keybr stores it: under `/read/john`.
  equal(seen().length, 2);
  keepEverywhere();
  deepEqual(seen(), ["prefs=new"]);
  at("/profile");
  deepEqual(seen(), ["prefs=new"]);
});

test("a copy left under one folder gives way to the site's", () => {
  clear();
  at("/read/john/1");
  document.cookie = "prefs=%7B%22color%22%3A%22light%22%7D; Path=/";
  document.cookie = "prefs=%7B%22color%22%3A%22dark%22%7D";
  dropStrayCopies();
  deepEqual(seen(), ["prefs=%7B%22color%22%3A%22light%22%7D"]);
  equal(document.documentElement.getAttribute("data-color"), "light");
});

test("with no look saved nothing is written", () => {
  clear();
  at("/read/john/1");
  keepEverywhere();
  dropStrayCopies();
  deepEqual(seen(), []);
});
