# Going back from a release

**Go back only if the release is harming people.** If you can fix forward, ship the fix instead.

Dropping the engine tables erases **every account's Read keystroke record, current and best scores, rank and
listed name**. Once you reopen the site, that history is gone for good. Reading progress and day records stay intact.

Going forward again creates empty tables. Browsers keep previously synced copies marked as sent, so they
will not send them again. The next time someone clicks **Sign out**, that browser erases its copy without warning.

The database copy you make below is the only way to recover those rows. If you call off the rollback, [put the
copy back](#if-you-call-off-the-rollback) **before** you let the site take traffic again. Restoring it later
would undo new work and could bring back deleted accounts.

## Before changing the database

Work from the repository root with the current release still checked out and its image still in place. Stop the
server and copy the database first. Then follow only the release sections you cross, in order. Stop on any
error. Only after the checks pass, check out the earlier commit, build it and start it with `compose.yaml`.

```sh
docker compose -f packages/gutentype-deploy/compose.yaml stop gutentype &&
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node --eval '
    const { DatabaseSync } = require("node:sqlite");
    const file = process.env.DATABASE_FILENAME;
    const copy = file + ".before-rollback";
    process.umask(0o077);
    const db = new DatabaseSync(file, { readOnly: true });
    db.prepare("VACUUM INTO ?").run(copy);
    const backup = new DatabaseSync(copy, { readOnly: true });
    require("node:assert/strict").equal(backup.prepare("PRAGMA quick_check").get().quick_check, "ok");
    console.log("Database copy checked.");
  '
```

Wait for `Database copy checked.` The copy is `database.sqlite.before-rollback` beside the database on the data
volume. Keep it private. Use the original database for the rollback. Delete the copy as soon as the version
you chose is serving requests.

## The release that counts a stop as 5 seconds

This release counts more than 5 seconds before a key as 5 seconds, and its command `rework-numbers.ts` wrote every
stored speed, score and best again by that rule. The earlier version has no such rule and does not leave out a stored
verse that is faster than a person can type, so such a verse could raise a rank there. With the server still stopped,
use the current image to give the stored numbers back the values that the earlier version works out:

```sh
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node --import @keybr/tsl packages/gutentype-server/lib/cli/rework-numbers.ts --as-typed
```

- Wait for `Every number is on the times as typed`. Running it twice is safe. It only reads the keystrokes, which are
  stored as typed in both versions, so nothing is lost either way.
- Skip it if you also go back past the release that adds Read keystrokes: its section drops these tables.
- Read progress is not changed. A verse typed on the newer version with a stop in it keeps the speed it was given.
- Going forward again, or if you call off the rollback after running it: once the newer version is serving, run the
  same command without `--as-typed`. It says how many verses it leaves out of the rank.
- Drill results, the chosen mark and the week's goal stay in the browser. Signing out or deleting an account on the
  earlier version does not erase them.

## The release that keeps verses in the browser by account

There is no command to run. This is about the verses in people's browsers; what the server has is not touched.

- While the earlier version is live, verses typed signed out on the newer version, and an account's verses not yet sent, are not shown. They return when the newer version returns.
- Verses typed signed out while the earlier version is live are not picked up when the newer version returns.

## The release that adds Read keystrokes, scores and leaderboard names

The earlier version can delete an account without erasing its keystrokes, scores or name. With the server still
stopped, use the current image to drop the four engine tables and check the same database before starting that version.

```sh
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node --import @keybr/tsl packages/gutentype-server/lib/cli/initdb.ts --drop-engine &&
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node --eval '
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(process.env.DATABASE_FILENAME, { readOnly: true });
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = ?").all("table").map(row => row.name);
    for (const name of ["gutentype_keystrokes", "gutentype_score", "gutentype_name", "gutentype_name_removed"]) {
      if (tables.includes(name)) throw new Error(name + " still exists");
    }
    for (const name of ["user", "gutentype_read_progress", "gutentype_day"]) {
      if (!tables.includes(name)) throw new Error(name + " is missing");
    }
    console.log("Engine rollback checked.");
  '
```

- When going back, wait for both `Engine tables removed.` and `Engine rollback checked.` Running the drop twice is safe.
- The drop also erases ranking exclusions and the record of removed names. It leaves all other tables alone.

## The release that adds day records (table `gutentype_day`)

The version before it does not know the table `gutentype_day`. It neither reads nor changes it, so the site runs, but
deleting an account there would leave that person's day records in the database, and `/privacy` promises that nothing is
left. Do not drop the table: for someone who has signed out or cleared their browser it is the only copy. Give the
database a rule instead, that deletes a person's day records together with their account:

```sh
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node -e 'new (require("node:sqlite").DatabaseSync)(process.env.DATABASE_FILENAME).exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE; CREATE TRIGGER IF NOT EXISTS gutentype_day_forget AFTER DELETE ON user BEGIN DELETE FROM gutentype_day WHERE user_id = OLD.id; END; DELETE FROM gutentype_day WHERE user_id NOT IN (SELECT id FROM user); COMMIT")'
```

- Run this with the server stopped, after making the copy above. If the earlier version has already served
  requests, the command also deletes the day records of accounts that are gone. Running it twice does no harm.
- What it deletes: day records whose account no longer exists, and nothing else. It makes no copy of anything.
- Going forward again: nothing to do. The newer version finds the table as it was, without the accounts deleted
  meanwhile. The rule can stay: the newer version deletes the same rows itself.

## If you call off the rollback

Use this only to undo the drop while the server is still stopped. **If either version has served requests since
the copy was made, do not restore it.** The command replaces the whole database. It checks the account IDs,
but matching IDs cannot tell you whether someone has typed more verses.

From the release with the engine, use SQLite to write the checked copy back over the database on the data volume.

```sh
docker compose -f packages/gutentype-deploy/compose.yaml run --rm --no-deps gutentype \
  node --input-type=module --eval '
    import { backup, DatabaseSync } from "node:sqlite";
    const file = process.env.DATABASE_FILENAME;
    const check = db => {
      if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw new Error("Database check failed");
      for (const name of ["gutentype_keystrokes", "gutentype_score", "gutentype_name", "gutentype_name_removed"]) {
        if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = ?").get(name)) throw new Error(name + " is missing");
      }
    };
    const copy = new DatabaseSync(file + ".before-rollback", { readOnly: true });
    check(copy);
    copy.prepare("ATTACH DATABASE ? AS live").run(file);
    if (copy.prepare("SELECT id FROM main.user EXCEPT SELECT id FROM live.user").get() ||
        copy.prepare("SELECT id FROM live.user EXCEPT SELECT id FROM main.user").get()) {
      throw new Error("Accounts changed. Leave the database in place.");
    }
    copy.exec("DETACH DATABASE live");
    await backup(copy, file);
    check(new DatabaseSync(file, { readOnly: true }));
    console.log("Database restored and checked.");
  '
```

Wait for `Database restored and checked.` before starting a version that understands the four tables.
If the check fails, keep the server stopped and the private copy intact.
