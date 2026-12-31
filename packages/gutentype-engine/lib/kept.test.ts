import { deepEqual, equal, notEqual } from "node:assert/strict";
import { test } from "node:test";
import { createKeptStore, type Mark, type WeekGoal } from "./index.ts";

class Memory implements Storage {
  readonly #items = new Map<string, string>();
  get length() {
    return this.#items.size;
  }
  key = (index: number) => [...this.#items.keys()][index] ?? null;
  getItem = (key: string) => this.#items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.#items.set(key, value);
  removeItem = (key: string) => void this.#items.delete(key);
  clear = () => this.#items.clear();
}

const mark: Mark = { lever: "speed", at: 462.5, above: true };
const goal: WeekGoal = {
  week: "2026-12-28",
  mark: { lever: "accuracy", at: 0.985, above: false },
  chapters: 2,
};

test("ISC-202: the mark and the week's goal are there after a reload, and the first goal kept stays", () => {
  const storage = new Memory();
  const store = createKeptStore(storage);
  store.chooseMark("a", mark);
  store.keepGoal("a", goal);
  const reloaded = createKeptStore(storage);
  deepEqual(reloaded.mark("a"), mark);
  deepEqual(reloaded.goal("a", goal.week), goal);
  reloaded.keepGoal("a", { ...goal, chapters: 1 });
  equal(createKeptStore(storage).goal("a", goal.week)!.chapters, 2);
  const next = { ...goal, week: "2027-01-04" };
  reloaded.keepGoal("a", next);
  deepEqual(createKeptStore(storage).goal("a", next.week), next);
  equal(createKeptStore(storage).goal("a", goal.week), null);
  store.chooseMark("a", null);
  equal(createKeptStore(storage).mark("a"), null);
});

test("a goal another tab kept first stays, and what it chose is read at once", () => {
  const storage = new Memory();
  const [one, two] = [createKeptStore(storage), createKeptStore(storage)];
  equal(two.goal("a", goal.week), null);
  one.keepGoal("a", goal);
  two.keepGoal("a", { ...goal, chapters: 1 });
  equal(two.goal("a", goal.week)!.chapters, 2);
  one.chooseMark("a", mark);
  deepEqual(two.mark("a"), mark);
});

test("each owner has an entry of its own, and what is taken out of the browser is gone from it", () => {
  const storage = new Memory();
  const store = createKeptStore(storage);
  store.chooseMark(null, mark);
  store.chooseMark("a", { ...mark, at: 1 });
  store.keepGoal("a", goal);
  for (const owner of ["b", "signed-out", "null", ""])
    equal(store.mark(owner), null, owner);
  equal(storage.length, 2);
  store.forget("a");
  equal(storage.length, 1);
  equal(store.mark("a"), null);
  equal(createKeptStore(storage).goal("a", goal.week), null);
  deepEqual(store.mark(null), mark);
});

test("a value stays the same object until it changes, as useSyncExternalStore asks", () => {
  const storage = new Memory();
  createKeptStore(storage).chooseMark("a", mark);
  const store = createKeptStore(storage);
  let told = 0;
  const leave = store.subscribe(() => told++);
  const first = store.mark("a");
  notEqual(first, null);
  equal(store.mark("a"), first);
  createKeptStore(storage).keepGoal("a", goal); // Another tab: the entry is written anew.
  equal(store.mark("a"), first);
  store.keepGoal("a", { ...goal, week: "2027-01-04" });
  equal(store.mark("a"), first);
  equal(told, 1);
  leave();
  store.forget("a");
  equal(told, 1);
});

test("a browser that refuses to store keeps them while the page is open, and spoiled entries count as none", () => {
  const storage = new Memory();
  const full = Object.assign(new Memory(), {
    setItem() {
      throw new Error("full");
    },
  });
  const store = createKeptStore(full);
  store.chooseMark("a", mark);
  store.keepGoal("a", goal);
  equal(store.mark("a"), mark);
  equal(store.goal("a", goal.week), goal);
  store.forget("a");
  equal(store.mark("a"), null);

  createKeptStore(storage).chooseMark("a", mark);
  const key = storage.key(0)!;
  for (const spoiled of [
    "{",
    "null",
    "[]",
    `{"mark":{"lever":"speed","at":null,"above":true},"goal":{"week":"soon"}}`,
    `{"mark":{"lever":"luck","at":1,"above":true}}`,
  ]) {
    storage.setItem(key, spoiled);
    equal(createKeptStore(storage).mark("a"), null, spoiled);
    equal(createKeptStore(storage).goal("a", goal.week), null, spoiled);
  }
});
