# Gutentype lane contracts

Fixed before the build lanes branch (2026-11-02). A lane may add to its own package freely; it changes nothing here without the integrator. Every name below is exported exactly as written.

## Packages and owners

| Package                                                      | Lane                                                                         | May modify these Keybr files                                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `@gutentype/content`                                         | integrator (done)                                                            | none                                                                                                                                           |
| `@gutentype/lesson`                                          | Learn                                                                        | `keybr-lesson-loader/lib/LessonLoader.tsx`, the practice settings file that lists lesson types                                                 |
| `@gutentype/read`                                            | Read                                                                         | none                                                                                                                                           |
| `@gutentype/server`                                          | Server                                                                       | `server/lib/app/routes.ts`, `server/lib/app/auth/controller.ts`, `server/lib/app/auth/module.ts`                                               |
| `@gutentype/pages`                                           | Shell                                                                        | `keybr-pages-browser/lib/App.tsx`, `keybr-pages-browser/lib/Template.tsx`, `keybr-lesson-ui/lib/styles.ts`, `keybr-textinput-ui/lib/styles.ts` |
| `@gutentype/tools`, `@gutentype/tests`                       | every lane adds its own files (`lib/<lane>-*.ts`, `lib/<criterion>.test.ts`) | none                                                                                                                                           |
| `@keybr/thirdparties` stub, `Shell.tsx`, `webpack.config.js` | integrator (done)                                                            |                                                                                                                                                |

Dependency lines in Keybr `package.json` files and `bun.lock` have one writer: the integrator. A lane that needs a new dependency says so in its report.

## 1. Pack API (`@gutentype/content`, built)

- `Pack` (Keybr `Enum` item): `Pack.ALL`, `Pack.BSB`, `Pack.KJV`; `pack.info: PackInfo` is `pack.json` as built: `id, label, short, language, license, sourceUrl, sourceSha256, verses, omitted: string[] ("<bookId> <c>:<v>"), letters: [letter, count][] most frequent first, books: {id, name, chapters: number[]}[]`. Book ids are lowercase names with dashes (`john`, `1-samuel`, `song-of-solomon`).
- `pack.letterOrder`, `pack.letterCounts()`, `pack.book(id)`, `pack.isOmitted(book, c, v)`.
- `loadBook(pack, bookId): Promise<BookText>`; `chapters[c][v]`, `""` is an omitted verse (16 in BSB, none in KJV). One webpack chunk per book.
- `loadWords(pack)`: `[word, count][]`, every distinct lowercase `[a-z]+` run, most frequent first.
- `loadLearn(pack): LearnData` `{fragments: string[][], blocklist: string[], divineNames: string[]}`. Placeholder today; the Learn lane's `gutentype-tools/lib/build-learn.ts` writes the real `learn.json` for each pack (run after `build-packs.ts`, which resets it).
- `gutentypeProps.pack` (`itemProp("gutentype.pack", Pack.ALL, Pack.BSB)`), `activePack(settings)`, `activePackFromJson(json)`.
- Copy: `siteName`, `tagline`, `translationLabel(pack)` ("Berean Standard Bible (BSB)"), `learnLine(pack)`, `challengeLine(pack, verses)`.
- Links: `GutentypePaths`, `readBookPath`, `readChapterPath`, `footerLinks(sha?)`, `sourceUrl(sha?)`, `gitSha` (from `process.env.GIT_SHA`, defined by the stub's `webpack-env.js`), `flaggedRoutes`.
- Counters: `countOnce(name, key?)`, `counterPath(name)`, `counterNames`.

Text rule: verses are stored exactly as the source has them. Keybr's text input already accepts `'` `"` `-` for curly quotes and dashes (`keybr-unicode/lib/normalize.ts:585-608`).

## 2. Read progress (`@gutentype/read` client, `@gutentype/server` server)

- Row: `VerseRow = {pack, book, chapter, verse, speed, accuracy, ts}`; speed in characters per minute as Keybr's `makeStats` gives it, accuracy 0..1, `ts` epoch ms.
- Signed out: IndexedDB database `gutentype-read`, store `rows`, key `[pack, book, chapter, verse]`.
- Signed in: `GET /_/gutentype/read?pack=<id>` returns `{rows: VerseRow[]}`; `PUT /_/gutentype/read` with body `{rows: VerseRow[]}` (only new rows) returns 204. Both 403 without a session.
- Merge: union by `(pack, book, chapter, verse)`, newest `ts` wins. Cursor: the address of Start and Continue names its verse (`/read/<book>/<chapter>?verse=<n>`), and the chapter page opens there; with no verse named, or when that one is typed, at the next verse of the chapter that is not omitted and has no row in any translation, back round to its first. A finished verse goes on by the same rule. Chapter done in a translation: every non-omitted verse has a row in it. Book done: every chapter done.
- First sign-in: GET, merge, PUT the local-only rows. No PUT happens without a session, and no session exists without consent (server-enforced): that is ISC-63.
- `@gutentype/read` exports, consumed by `@gutentype/pages`:
  - `ReadIndexPage`, `ReadBookPage`, `ReadChapterPage`, `SharePage`: React components taking no props (they read route params with react-router `useParams` and the pack from settings).
  - `NextVerseOffer`: no props; renders a one-click link to the next verse of John not typed in any translation, or nothing.
  - `useReadProgress(pack): {rows: VerseRow[], loading: boolean}`, `nextUntypedVerse(rows, pack, bookId, bookInfo?)`.
  - `syncReadProgress(): Promise<void>`: the first-sign-in merge, called by the account page after sign-in.

## 3. Routes

One list, `GutentypePaths`: `/`, `/read`, `/read/:book`, `/read/:book/:chapter`, `/share`, `/share.png`, `/translations`, `/privacy`, `/donate`, `/account`, `/help`, `/learn`, `/leaderboard`, each also under `/{locale}`.

- `/leaderboard` is the all-time Gutentype leaderboard (§ 9). It is public and independent of Keybr's disabled `/high-scores`.

- Learn lives at `/learn`. Its old address `/index` (and `/{locale}/index`) goes there, on the server and in the browser.
- The share link carries the card in its query: `pack, book, wpm, acc, date, typed, total, books`, and nothing else. `typed` of `total` is the person's whole-Bible standing (ISC-109) and `books` the strip of all 66 books, one digit each in Bible order: 0 not started, 9 finished, 1 to 8 the ninths typed. A link made before the card had them lacks them, and its card shows without; so does one whose `books` is not a real strip. A link whose numbers contradict each other is never an error page: `books` is dropped when the card's own book is not a 9 in it, or when `typed` is a number of verses its 66 digits cannot add up to; `typed`, `total` and `books` are all dropped when `typed` is less than the verses of the card's own book, or more than `total`. `/share.png` takes the same query and answers a PNG; the pages add `v`, the drawing's version, which the server ignores.
- One reader, `parseShareLink` in `@gutentype/challenge/lib/share-link.ts`, for the server and the browser. A link made here gives `wpm` (up to 400) and `acc` (percent) as whole numbers. A decimal is rounded to the nearest one, an `acc` up to 1 is the fraction the first links gave (`0.98` is 98%, `1` is 100%), and `date` is any day of the calendar, `YYYY-MM-DD`. Anything else in one of the first five fields is no card: 404 from the server, a notice in the browser.

- Browser: `gutentypeRoutes(Template, Title)` in `@gutentype/pages` returns a Fragment of `<Route>` elements (a function call, not a component: react-router asserts on element type). `App.tsx` renders it inside `<Routes>` before `*`, points `/` at `GutentypeHome` and `/account` at the Gutentype account page.
- Server: `@gutentype/server` registers a controller with a GET for each path above (locale variants included) that renders Keybr's `Shell` with `body`: real content from pack metadata only (book list, license text, privacy text, home line), so curl checks see it. It copies Keybr's `renderPage`/`pageData` (`server/lib/app/page/controller.tsx:186-227`) rather than importing it.
- 404 by env flag, default off: `GUTENTYPE_MULTIPLAYER` (`/multiplayer`, `/_/game/*`), `GUTENTYPE_HIGHSCORES` (`/high-scores`, `/_/high-scores`); also `/privacy-policy` and `/terms-of-service` (Keybr's keybr.com text), always 404. The browser hides the same routes with constants in `@gutentype/content` (`flaggedRoutes`).

## 4. Counters

`POST /_/count/{name}`, `name` in `book-finished`, `lesson-ten`; no body. The client is `countOnce` (`credentials: "omit"`, `keepalive`, a local once-flag). The server always answers 204, unknown names included, and never throws (Keybr's error handler logs every header, IP included). Table `gutentype_counter(name, day, count)`, primary key `(name, day)`; no id, IP or user column. `gutentype-tools/stats.ts` sums the last 90 days per name. Who sends: Read sends `book-finished` with the book id as key when a book is done; the Shell lane's home sends `lesson-ten` when the local result count first reaches ten.

Lesson buckets (ISC-75, ISC-76; Chuck, 2026-11-02: compare against Gutentype's own people, everyone anonymously): after each finished Learn lesson the browser sends one `POST /_/count/lesson-s<wpm>-a<pct>` (e.g. `lesson-s40-a96`): speed in 5 wpm steps 0 to 150 (150 holds anything faster), accuracy a whole percent rounded down. The server stores only names matching `^lesson-s(0|[1-9][0-9]{0,2})-a(0|[1-9][0-9]{0,2})$` with speed a multiple of 5 up to 150 and accuracy up to 100; anything else is 204 and stored nowhere. Shared names and limits: `@gutentype/content` `lib/lesson-bucket.ts`. Client: `countLesson(lesson)` and `markLessonsCounted(ts)` in `counter.ts`; one localStorage flag `gutentype.counted.lesson` holds the newest counted lesson time, so a lesson at or before it is never sent and the results a page loads with are never sent. Sender: `LessonSpeedCounter` (`@gutentype/profile`), mounted in `gutentype-pages` `LearnPractice.tsx`.

`GET /_/gutentype/population` answers 200 `{days: 90, since: "YYYY-MM-DD", lessons, speed: number[31] | null, accuracy: number[101] | null}`; `speed[i]` counts lessons from `i*5` wpm to the next step, `accuracy[p]` lessons at `p`%; both null under 100 lessons. `Cache-Control: public, max-age=600`, no Set-Cookie; a database error is a 503 answered in the handler (never thrown, so Keybr's error handler never logs the request). Profile's two histograms and the Typing Test report read it (swapped in by `packages/gutentype-profile/keybr-replacements.json`); "faster than N%" counts lessons, not people.

## 5. Sign-in and account (Shell form, Server checks)

- `POST /auth/login/register-email` body `{email, birthYear, consent: true}`: 400 with no row written when `birthYear` says under 13 or `consent` is not `true`; 429 past 3 links per address per hour or 20 per IP per hour (`gutentype_sign_in_attempt(email_hash, ip_hash, created_at)`, salted SHA-256, pruned after an hour).
- `GET /auth/oauth-init/google?birthYear=&consent=true` stores both in the session beside Keybr's `authState`; the callback refuses to create a user without them. Google requests the `email` scope only; facebook and microsoft are not registered.
- `GET /login/{token}` renders a page with one "Sign in" button; `POST /login/{token}` consumes the token: single use, 15 minutes, made with `crypto.randomBytes`. Mail scanners that prefetch links cannot burn it.
- `DELETE /_/account` (Keybr's route) names the account it deletes in the header `X-Gutentype-Account`, the page's `user.id`; 409, and nothing deleted, when another one is signed in by now or none is named. It also deletes the person's login requests, read progress, day records, sign-in attempts, their stats and settings files (and Keybr's renamed stats copies) and their entries in `highscores.json`.
- The consent sentence, shown before the first sync, plain words: "Signing in stores your email, which books and chapters you typed, on which days and for how many minutes you typed, and every key you press in Read, with its timing and whether it was right, so they follow you to other devices. Key timing like this can identify a person."
- Agreement to an older sentence does not authorize keystroke sync or ranking. Until the person agrees to this wording, the record stays in the browser.

## 6. Stored data (for `/privacy`, `purgeUser` and the schema check)

Signed out: nothing on the server; in the browser, Keybr's settings and results (localStorage, IndexedDB `history`), Gutentype's read rows (IndexedDB `gutentype-read`) and day records with the goal and the account's public id (IndexedDB `gutentype-daily`), the Read keystroke record (IndexedDB `gutentype-keystrokes`, below), the counter once-flags, the theme cookie `prefs`. Signed in, on the server: Keybr tables `user` (id, email, name, anonymized, created_at), `user_external_id` (provider, id, name, url, image_url), `user_login_request`, `order` (always empty, checkout removed); Gutentype tables `gutentype_read_progress`, `gutentype_day`, `gutentype_counter`, `gutentype_sign_in_attempt`; files under the data directory: per-user stats and settings, `highscores.json` entries; session files (14 days). Sessions use Keybr's cookie only after sign-in starts.

The keystroke record in the browser, signed out and signed in (`@gutentype/engine` `lib/store.ts` and `lib/sync/`):

- IndexedDB `gutentype-keystrokes`, store `verses`, key `[owner, finishedAt]`: one row per finished verse in Read, repeats and touch typing included. `owner` is the account's public id, or `0` for a verse typed signed out; `sent` says whether the account has it. On a row typed signed out, `heldFor` is the public id of the first account that signed in after it. That account sees it at once and owns it, unsent, once it has agreed; no other account ever gets it, and signing out leaves it held.
- The same database, store `bindings`, key the account's public id: a random id made when the account opens its record here and deleted when the record is erased, so that a page opened before the erase writes nothing after it.
- Local storage `gutentype.keys-agreed.<user id>`: this account agreed to the sentence that names keystrokes. It stays after a sign-out and goes when the account is deleted here.
- `gutentype.keys-agreed`, in local storage for an email link and in session storage for Google: the sentence was accepted on the sign-in form. It holds the time and a digest of the address, or the word `google`, and counts once, for 15 minutes.
- Local storage `gutentype.keys-pulled.<user id>.<pack>`: how far the account's record has been read here, and when it was last read from the start. It goes with the account's rows.
- Local storage `gutentype.keys-erase`: the public ids of accounts whose rows are still to be erased here. It is crossed off once they are.

The Sign out button sends what is unsent and then erases the account's rows; deleting the account here erases them too. When a session only runs out they stay, unseen, until that account signs in again.

## 7. Phones and layout

`/` is the whole-Bible challenge at every width, and Learn lives at `/learn`; Learn stays desktop-first, and tells a phone that Read works best there. `Template.tsx` carries `data-gt="layout"`, `data-gt="nav"` and `data-gt="main"` so a Gutentype stylesheet can stack the layout under 40rem; Read pages never use Keybr's `Screen` (60rem minimum width).

## 8. Day records (`@gutentype/challenge` arithmetic, `@gutentype/server` server)

- Record: `DayRecord = {date, minutes, goal, met}`, defined with its merge rule and its bounds in `gutentype-challenge/lib/daily/contract.ts`.
- In the browser: IndexedDB database `gutentype-daily`, with the days, the goal and the public id of the account they belong to. Days typed signed out go to the first account that signs in; the Sign out button, deleting the account or signing in as someone else erases them. When a session only runs out, they stay in the database, unseen, until that person signs in again; minutes typed there meanwhile are then added to them. `daysStore` does this: await `daysStore.leave({send})` before leaving an account and read its answer. With `send: true` it erases nothing the account does not have, unless `anyway` is passed too. An erase the browser refused is noted in local storage (`gutentype.days-erase`, the account's public id) and done at the next load, before anything is read. Opening `/auth/logout` without that button sends nothing and erases nothing: it may end the session, and the days then stay as after a session that ran out. No header proves that the person asked for it: a link in a mail program, or in some browsers one that hides its page, looks like an address typed by hand. A request that is provably from another site (`askedByAnotherSite`) does not end the session and goes to the account page.
- Tabs: the records belong to whoever the browser is signed in as. A page that was loaded for someone else goes over to them (`view().moved`), and typing there counts for them. A page the browser kept from an account that has signed out since binds nothing as it loads: before days change hands the store asks the server for that account's days, and on 403 or 409 the page is `moved` from the start. With no answer in five seconds it binds, unless the browser kept the page or another account's days would go; then it is `moved` until the server has answered. An open page that hears 403 or 409 later, to a GET or a PUT, puts the account's days away, as when a session runs out, and is `moved` too.
- Signed in: `GET /_/gutentype/days` returns `{days: DayRecord[]}`, oldest first; `PUT /_/gutentype/days` with body `{days: DayRecord[]}` returns 200 with `{days: DayRecord[]}`, what the account now holds for the dates sent. Both name the account the page believes is signed in, its `user.id`, in the header `X-Gutentype-Account`: 409, and nothing read or stored, when it is another one or none is named. 403 without a session, or when the account is deleted. Every answer is `no-store`. Table `gutentype_day(user_id, date, minutes, goal, met)`, primary key `(user_id, date)`.
- Bounds: `isDayRecordBatch`, at most `maxDayRecords` records a request and none before `firstDailyDate`, the day this ships. One record out of bounds is a 400 for the whole request and nothing is stored. The server does not know a person's time zone, so "the future" is any date later than today in UTC+14, where the date changes first. The browser sends nothing dated after the person's own today. A body over 512 KiB is refused before it is parsed.
- Client: `daysStore` and `useDays()` in `gutentype-challenge/lib/days/`. Typing pages call `daysStore.add(ms, endedAtMs)`: Learn with a new result's `time` and `timeStamp`, Read with one gap from `createReadTimer`. The account hears of new minutes at most every 15 seconds, when the page is hidden or left, and on the next load. An open page asks for what other browsers sent when it is looked at again and every five minutes. A typing page calls `load()` as it loads (`useDays` does): binding late, after another tab has signed in, would hide that person's days.
- The goal is Keybr's `lesson.dailyGoal` setting, already kept with the account. The store takes a signed-in person's from the page data. A page that shows or adds to today calls `useDailyGoal(settings)`, which hands the goal to `daysStore.setGoal(goal)` when the settings are loaded and when they change (a page that is `moved` changes no goal: its settings are someone else's); until then the goal of someone signed out is `null`, the bar draws nothing, and minutes wait unjudged and unsent.
- Agreement: nothing is sent for an account until its person has agreed to the consent sentence that names days. The mark is in this browser's local storage: `gutentype.days-agreed.<user id>`. Accepting the sentence on the sign-in form leaves `gutentype.days-agreed`, for that attempt only: 15 minutes, once, for the account with the address the link was asked for (the mark holds a digest of it), or, in session storage, for the Google account the same tab comes back with. `view().unasked` is null until it is known. An account that already holds day records counts as agreed. The server stores nothing for it.
- Merge: `mergeDayRecords`, on both sides: the larger minutes win, a met day stays met and keeps the smallest goal it was met by.
- Time typed with the goal switched off (goal 0) stays in its browser, apart from what was typed that day with the goal on, which is sent. Signing out asks about it, whichever day it was typed.
- On the pages: `TodayLine` at the foot of the typing screens, `TodaySide` beside Continue on `/`, both around the one `GoalBar`. `daysStore.reached()` is the day whose goal was met by typing on this page, for the one goal notice; `useDailyGoal` ends it (`seen`) when the page is left. It is held in memory only.

## 9. Read keystrokes and ranking

The following tables extend § 6. All times are epoch milliseconds.

- `gutentype_keystrokes(user_id, pack, book, chapter, verse, finished_at, touch, speed, accuracy, keys)` keeps one row per typing of a verse. The primary key is `(user_id, finished_at)` because an account cannot have overlapping attempts. A second index orders each pack by finish time. The server computes speed and accuracy in the units of § 2. The compact keys occupy one text column.
- `gutentype_score(user_id, score, best, keyboard_verses, updated_at, dropped)` keeps one row per account. Current and best scores are null until the person qualifies. The count starts at zero and the exclusion flag starts off. Rank uses best scores among accounts that have agreed and have not been dropped.
- `gutentype_name(user_id, name, name_lower)` stores one deliberately chosen name per account. The lowercase copy is unique. Names are 3 to 20 characters. Never take a name from an account profile.
- `gutentype_name_removed(name, removed_at)` records each administrative removal without an account id. Account deletion clears the other three tables for that account.

For rollback, stop the server and copy the database first. From the version with the engine, run `node --import @keybr/tsl packages/gutentype-server/lib/cli/initdb.ts --drop-engine` against that database before starting the previous version. This deletes only these four tables and all their rows. Running it twice is safe. Normal startup creates missing tables again.

### Engine API

For `keys`, `score` and `name`, send `X-Gutentype-Account` as in § 8. The server checks for a session (403) and a matching account (409) before reading any body. All engine replies use `Cache-Control: no-store`. The public routes require neither header nor session. A signed-out browser sends no score, keystrokes or id.

- `GET /_/gutentype/keys?pack=<id>` reads a batch for one translation. The last empty batch is `{rows: [], next: null}`.
- `PUT /_/gutentype/keys` takes JSON `{pack, rows}` up to 4 MiB. The server skips each entry with the wrong text for its verse, typing faster than the bounds or times that overlap another entry for that account. It stores the rest and answers 204 with no body. The browser then marks the whole batch sent, including skipped entries, so it never retries a refused entry. After the account checks, only a malformed body or an oversized batch gets a 4xx response.
- `GET /_/gutentype/score` returns `{score, best, keyboardVerses, name, place, ranked}`. The handler reads the listed name from `gutentype_name` and calls `rankFor(userId)` for `{place, ranked}`. A new account starts with zero keyboard verses and null score, best, name and place.
- Public `GET /_/gutentype/spread` provides counts by best score band. Below 20 ranked people it answers 204 with no body. The client must skip parsing on 204.
- Public `GET /_/gutentype/leaderboard` returns `{top, around, you}`. Up to 100 named best scores appear in `top`. The viewer's row and one neighbour on each side go in `around` when available. This list is empty for a signed-out or unranked viewer. Each row contains only `name`, `score` and `place`. The viewer's own listed name is `you`, a string or null.
- `PUT /_/gutentype/name` takes JSON `{name}` up to 1 KiB and answers 200 with `{name}`. `DELETE /_/gutentype/name` removes the name and answers 200 with `{name: null}`. If a name is too short or too long, uses disallowed characters, is taken or contains a blocked word, the handler writes 400 with `{reason}` directly. The reason is a plain sentence. Throwing an application error would change the response shape.

The handlers read and write the four tables above. A stored batch updates the account's score in the same transaction. The pace bounds are one function, `plausiblePace` in `@gutentype/engine`: the server stores no verse that fails it, and the browser keeps such a verse and leaves it out of its own score. The stored record and score handlers are in `keys.ts` and `score.ts`. Ranking and names use `rank.ts`, `spread.ts`, `leaderboard.ts` and `name.ts`.
