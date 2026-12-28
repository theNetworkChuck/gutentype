# Going back from a release

Run the earlier version the way every version is run (`compose.yaml`): check out its commit and build it. Then do what
is listed here for each release you went back over. Take a copy of the data volume first: nothing below can be undone.

## The release that adds day records (table `gutentype_day`)

The version before it does not know the table `gutentype_day`. It neither reads nor changes it, so the site runs, but
deleting an account there leaves that person's day records in the database. `/privacy` promises that nothing is left, so
remove the table:

```sh
docker compose -f packages/gutentype-deploy/compose.yaml exec gutentype \
  node -e 'new (require("node:sqlite").DatabaseSync)(process.env.DATABASE_FILENAME).exec("PRAGMA busy_timeout = 5000; DROP TABLE IF EXISTS gutentype_day")'
```

- When: after the earlier version is running. The newer one makes the table again, empty, whenever it starts.
- What it deletes: every day record kept with an account: for each person and date, the minutes typed, the daily goal
  and whether it was met. Accounts, settings, lesson statistics and reading progress are not touched.
- What it does not delete: the copies in people's browsers. The earlier version neither reads nor sends them. When the
  newer version is put back, each browser that is still signed in sends its copy again.
