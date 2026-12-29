import { ok } from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { consentSentence } from "@gutentype/pages";

test("ISC-167: the sign-in contract quotes the warning shown before sync", async () => {
  const contracts = await readFile(
    new URL("../../gutentype-tools/docs/CONTRACTS.md", import.meta.url),
    "utf8",
  );
  const signIn = contracts.slice(
    contracts.indexOf("## 5. Sign-in"),
    contracts.indexOf("## 6. Stored data"),
  );
  ok(signIn.includes(`"${consentSentence}"`));
});
