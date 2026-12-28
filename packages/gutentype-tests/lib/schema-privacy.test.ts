/*
 * ISC-64: the database schema holds only the fields `/privacy` names. The schema is dumped from a fresh database
 * made by Gutentype's own initdb; every column must be in `storedFields`, and every entry of `storedFields` names
 * the phrase on the privacy page that covers it. `packages/gutentype-tools/scripts/schema-vs-privacy.sh` runs the
 * same comparison as a diff.
 */
import "./server-env.ts";
import { deepEqual, match, ok } from "node:assert/strict";
import { test } from "node:test";
import { privacyCopy } from "@gutentype/content";
import { dumpSchema, initDatabase, storedFields } from "@gutentype/server";
import { makeKnex } from "@keybr/config";

const privacyText = privacyCopy.sections
  .flatMap((s) => [s.heading, ...s.paragraphs])
  .join(" ");

test("every stored field is named on /privacy", () => {
  for (const [column, phrase] of Object.entries(storedFields)) {
    ok(
      privacyText.includes(phrase),
      `${column}: "${phrase}" is not on /privacy`,
    );
  }
});

test("/privacy says what becomes of day records typed signed out, on signing out, when a session runs out and on deletion", () => {
  const section = (heading: string) =>
    privacyCopy.sections
      .find((s) => s.heading === heading)!
      .paragraphs.join(" ");
  const says = {
    "If you never sign in": [
      /As long as nobody signs in or asks for a sign-in email in this browser, nothing about you is stored on our server apart from the error log/,
      /become part of that person's account, whoever typed them/,
    ],
    "If you sign in": [
      /No day record is sent before you have agreed/,
      /goal switched off is never sent/,
      /If that does not work, the page says so, and you choose/,
      /does not let us delete it, the page says so and how to remove it yourself/,
      /If the browser lets us keep a note of it, we try again when the site is next opened there/,
      /A page that is still open can go on showing it and adding to it, and so can a page the browser brings back/,
      /A page our server sends after that does not show it/,
      /minutes typed there in the meantime without an account added to it/,
      /your copy is deleted, together with anything in it that had not been sent/,
      /that counts for 15 minutes/,
      /for an emailed link, a short code made from your email address, not the address itself; for Google, the word google/,
      /If you open the sign-out address yourself, without the button, nothing is sent and nothing is deleted\. The copy stays in that browser, as it does when a session runs out\./,
    ],
    "Children": [
      /As long as nobody signs in or asks for a sign-in email in that browser, nothing about you is stored on our server apart from the error log/,
      /go to that account and are stored on our server with it/,
    ],
    "Deleting your account": [/A copy in another browser .* stays there/],
  };
  for (const [heading, phrases] of Object.entries(says)) {
    for (const phrase of phrases) match(section(heading), phrase);
  }
  ok(!/nothing is stored on our server/.test(privacyText));
  ok(!privacyText.includes("the only things that leave a signed-out browser"));
  ok(!/cookie named signed-out/.test(privacyText));
});

test("the schema holds exactly the fields /privacy names", async () => {
  const knex = makeKnex();
  try {
    await initDatabase(knex);
    deepEqual(await dumpSchema(knex), Object.keys(storedFields).sort());
  } finally {
    await knex.destroy();
  }
});
