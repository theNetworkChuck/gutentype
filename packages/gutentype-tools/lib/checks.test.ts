import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { equal } from "rich-assert";

/*
 * The check scripts that search the tree must fail on what they claim to catch. Each case is planted in a scratch
 * repository. The keys are made here, so that no tracked file holds one.
 */

const scripts = join(import.meta.dirname, "../scripts");
// A git hook sets GIT_DIR and more, which would point git at the real repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

/** The exit code of a check in a repository that holds these files. */
async function check(
  script: string,
  files: Readonly<Record<string, string>>,
): Promise<number | null> {
  const root = await mkdtemp(join(tmpdir(), "gt-check-"));
  try {
    execFileSync("git", ["init", "-q", root], { env });
    for (const [name, text] of Object.entries(files)) {
      await mkdir(dirname(join(root, name)), { recursive: true });
      await writeFile(join(root, name), text);
    }
    execFileSync("git", ["-C", root, "add", "."], { env });
    return spawnSync("bash", [join(scripts, script), root], { env }).status;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const hex = "0a1b2c3d".repeat(4);
const oldKey = `key-${hex}`;
const newKey = `${hex}-0a1b2c3d-4e5f6a7b`;
const token = "aB3-_".repeat(8);
const keySetting = "MAIL_KEY";
const example = "packages/gutentype-deploy/env.production.example";
const settings = [
  "MAIL_ACCOUNT",
  keySetting,
  "MAIL_FROM_ADDRESS",
  "MAIL_FROM_NAME",
];
const blank = settings.map((name) => `${name}=\n`).join("");

for (const [name, text] of [
  ["an old key alone", oldKey],
  ["an old key in quotes", `const key = "${oldKey}";\n`],
  ["an old key after a colon", `api:${oldKey}@host\n`],
  ["a new key alone", newKey],
  ["a new key in quotes", `const key = '${newKey}';\n`],
  ["a new key at the end of a line", `the key is ${newKey}\nmore\n`],
  ["a value in a settings file", "APP=1\nMAIL_KEY=x\n"],
  ["an exported value", `export ${keySetting}='x'\n`],
  ["an inline value", `APP=1 ${keySetting}=x run\n`],
  ["an assignment with spaces", `${keySetting} = x\n`],
  ["a token alone", token],
  ["a token in quotes", `const token = "${token}";\n`],
  ["an unquoted CF_API_TOKEN assignment", `CF_API_TOKEN=${token}\n`],
  ["an unquoted token in YAML", `token: ${token}\n`],
  ["an unquoted MAIL_KEY in YAML", `  ${keySetting}: ${token}\n`],
  ["a cfk_ token", `cfk_${token}\n`],
  ["a bearer header", `Authorization: Bearer ${token}\n`],
  ["an account token in prose", `example cfat_${token} here\n`],
  ["a user token in prose", `example cfut_${token} here\n`],
]) {
  test(`mail-key-check fails on ${name}`, async () => {
    equal(await check("mail-key-check.sh", { "a/file.txt": text }), 1);
  });
}

test("mail-key-check passes on a tree with no key", async () => {
  const text = `MAIL_KEY=\n# MAIL_KEY= goes here\n${hex}\nkey-${hex}0\nx${newKey}\n`;
  equal(
    await check("mail-key-check.sh", { "a/file.txt": text, [example]: blank }),
    0,
  );
});

test("mail-key-check ignores a 40-character prefix of a longer integrity hash", async () => {
  const integrity = `sha512-${"a".repeat(33)}/${"b".repeat(52)}==`;
  equal(
    await check("mail-key-check.sh", {
      "package-lock.json": JSON.stringify({ integrity }),
    }),
    0,
  );
});

test("the production example must have exactly the four blank mail settings", async () => {
  for (const name of settings) {
    const line = `${name}=\n`;
    for (const value of ["", `${name}=x\n`]) {
      equal(
        await check("mail-key-check.sh", {
          [example]: blank.replace(line, value),
        }),
        1,
      );
    }
  }
  equal(
    await check("mail-key-check.sh", { [example]: blank + "MAIL_EXTRA=\n" }),
    1,
  );
});

const controller = "packages/server/lib/app/auth/controller.ts";
const call = "await mailer.sendMail(gt.signInMessage({ email }));\n";

test("one-mail-check passes on the one call", async () => {
  equal(await check("one-mail-check.sh", { [controller]: call }), 0);
});

for (const [name, files] of Object.entries<Record<string, string>>({
  "no call": { [controller]: "\n" },
  "a second call": { [controller]: call + call },
  "a call elsewhere": {
    [controller]: call,
    "packages/server/lib/other.ts": "x.sendMail(message);\n",
  },
  "another holder of the mailer": {
    [controller]: call,
    "packages/server/lib/other.ts": "container.get(Mailer);\n",
  },
  "another file that names the mail service": {
    [controller]: call,
    "packages/server/lib/other.ts": 'fetch("https://api.resend.com/emails");\n',
  },
})) {
  test(`one-mail-check fails on ${name}`, async () => {
    equal(await check("one-mail-check.sh", files), 1);
  });
}
