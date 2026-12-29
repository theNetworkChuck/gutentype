# Going back from a release

Work from the repository root with the current release still checked out and its image still in place. Stop the
server and copy the database first. Then follow the section for each release you cross, in order. Stop on any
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
volume. Keep it private and delete it as soon as the earlier version runs. Use the original database throughout.
Restoring a copy to go back or forward would bring back accounts deleted after the copy was made.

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
- The drop erases every account's Read keystrokes, current and best scores, ranking exclusions and leaderboard
  names, plus the record of removed names. It leaves all other tables, including accounts, Read progress and day
  records, and all browser data alone.
- Going forward again, normal startup creates the four tables empty. It does not restore the deleted rows.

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
