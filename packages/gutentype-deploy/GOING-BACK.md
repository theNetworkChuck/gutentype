# Going back from a release

Do what is listed here for each release you go back over. Then run the earlier version the way every version is run
(`compose.yaml`): check out its commit and build it.

A copy of the data volume is for a disaster only, never a way back or forward: it would bring back accounts that were
deleted after it was made. If you take one, delete it as soon as the version you wanted runs.

## The release that adds day records (table `gutentype_day`)

The version before it does not know the table `gutentype_day`. It neither reads nor changes it, so the site runs, but
deleting an account there would leave that person's day records in the database, and `/privacy` promises that nothing is
left. Do not drop the table: for someone who has signed out or cleared their browser it is the only copy. Give the
database a rule instead, that deletes a person's day records together with their account:

```sh
docker compose -f packages/gutentype-deploy/compose.yaml exec gutentype \
  node -e 'new (require("node:sqlite").DatabaseSync)(process.env.DATABASE_FILENAME).exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE; CREATE TRIGGER IF NOT EXISTS gutentype_day_forget AFTER DELETE ON user BEGIN DELETE FROM gutentype_day WHERE user_id = OLD.id; END; DELETE FROM gutentype_day WHERE user_id NOT IN (SELECT id FROM user); COMMIT")'
```

- When: while the newer version still runs, just before the earlier one is started. If the earlier one is running
  already, run it now: it also deletes the day records of accounts that are gone. Running it twice does no harm.
- What it deletes: day records whose account no longer exists, and nothing else. It makes no copy of anything.
- Going forward again: nothing to do. The newer version finds the table as it was, without the accounts deleted
  meanwhile. The rule can stay: the newer version deletes the same rows itself.
