/* ISC-111: a page made for an account that has signed out since still opens, and loses nothing this browser holds. */
import { afterEach, beforeEach, test } from "node:test";
import { fakeAdapter, FakeHttpResponse } from "@fastr/fetch";
import { accountHeader } from "@gutentype/content";
import { ResultFaker } from "@keybr/result";
import {
  type OpenRequest,
  openResultStorage,
} from "@keybr/result-loader/lib/internal/storage.ts";
import { type ResultStorage } from "@keybr/result-loader/lib/internal/types.ts";
import { Settings } from "@keybr/settings";
import { deepEqual, equal, rejects } from "rich-assert";
import { openSettingsStorage, STORAGE_KEY, untilSignedOut } from "./storage.ts";

const guests = JSON.stringify({ "lesson.dailyGoal": 12 });
const url = "/_/sync/settings";

function reset() {
  fakeAdapter.reset();
  localStorage.clear();
}
beforeEach(reset);
afterEach(reset);

test("a signed-out person's settings survive a page of an account that has signed out", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  fakeAdapter.on.PUT(url).replyWith("", { status: 403 });
  const settings = await openSettingsStorage("someone", null).load();
  equal(JSON.stringify(settings.toJSON()), guests);
  equal(localStorage.getItem(STORAGE_KEY), guests);
});

test("a setting changed on such a page is saved in the browser", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  fakeAdapter.on.PUT(url).replyWith("", { status: 403 });
  const storage = openSettingsStorage("someone", null);
  await storage.load();
  const changed = { "lesson.dailyGoal": 20 };
  await storage.store(new Settings(changed));
  equal(localStorage.getItem(STORAGE_KEY), JSON.stringify(changed));
});

test("ISC-205: the settings are sent for the page's account, and another account does not get them", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  const asked: (string | null)[] = [];
  fakeAdapter.on.PUT(url).reply(async (request) => {
    asked.push(new Headers(request.headers as any).get(accountHeader));
    return await FakeHttpResponse.of("", { status: 409 })(request);
  });
  const storage = openSettingsStorage("someone", null);
  equal(JSON.stringify((await storage.load()).toJSON()), guests);
  deepEqual(asked, ["someone"]);
  // The page goes on with this browser's settings, as one of an account that signed out does.
  const changed = { "lesson.dailyGoal": 20 };
  await storage.store(new Settings(changed));
  equal(localStorage.getItem(STORAGE_KEY), JSON.stringify(changed));
  equal(asked.length, 1);

  await rejects(
    openSettingsStorage("someone", changed).store(new Settings(changed)),
  );
});

test("settings the server did not take stay in the browser", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  fakeAdapter.on.PUT(url).replyWith("", { status: 500 });
  await rejects(openSettingsStorage("someone", null).load());
  equal(localStorage.getItem(STORAGE_KEY), guests);
});

test("an account without settings is given this browser's, once", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  fakeAdapter.on.PUT(url).replyWith("", { status: 200 });
  const storage = openSettingsStorage("someone", null);
  equal(JSON.stringify((await storage.load()).toJSON()), guests);
  equal(localStorage.getItem(STORAGE_KEY), null);
  equal((await storage.load()).isNew, false);
});

test("settings another tab saved while the account was given the older ones stay in the browser", async () => {
  const newer = JSON.stringify({ "lesson.dailyGoal": 20 });
  localStorage.setItem(STORAGE_KEY, guests);
  fakeAdapter.on.PUT(url).replyWith("", { status: 200 });
  const loading = openSettingsStorage("someone", null).load();
  localStorage.setItem(STORAGE_KEY, newer);
  equal(JSON.stringify((await loading).toJSON()), guests);
  equal(localStorage.getItem(STORAGE_KEY), newer);
});

test("an account's own settings win and leave the browser's alone", async () => {
  localStorage.setItem(STORAGE_KEY, guests);
  const own = { "lesson.dailyGoal": 45 };
  const settings = await openSettingsStorage("someone", own).load();
  deepEqual(settings.toJSON(), own);
  equal(localStorage.getItem(STORAGE_KEY), guests);
});

test("signed out, the settings are this browser's", async () => {
  const storage = openSettingsStorage(null, null);
  const first = await storage.load();
  equal(first.isNew, true);
  equal((await storage.load()).isNew, false);
  localStorage.setItem(STORAGE_KEY, guests);
  await storage.store(await storage.load());
  equal(localStorage.getItem(STORAGE_KEY), guests);
});

const open = (userId: string | null): ResultStorage =>
  openResultStorage({ type: "private", userId } as OpenRequest);

test("Learn's results on such a page are the signed-out person's", async () => {
  const [one, two] = new ResultFaker().nextResultList(2);
  const guest = open(null);
  await guest.clear();
  await guest.append([one]);
  fakeAdapter.on.GET("/_/sync/data").replyWith("", { status: 403 });
  const storage = untilSignedOut(open("someone"), guest);
  equal((await storage.load()).length, 1);
  await storage.append([two]);
  equal((await guest.load()).length, 2);
  await guest.clear();
});

test("two lessons refused at the same moment are both kept in the browser", async () => {
  const [one, two] = new ResultFaker().nextResultList(2);
  const guest = open(null);
  await guest.clear();
  fakeAdapter.on.POST("/_/sync/data").replyWith("", { status: 403 });
  const storage = untilSignedOut(open("someone"), guest);
  await Promise.all([storage.append([one]), storage.append([two])]);
  equal((await guest.load()).length, 2);
  await guest.clear();
});

test("another failure is still one", async () => {
  fakeAdapter.on.GET("/_/sync/data").replyWith("", { status: 500 });
  await rejects(untilSignedOut(open("someone"), open(null)).load());
});
