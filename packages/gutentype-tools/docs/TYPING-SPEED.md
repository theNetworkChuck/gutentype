# Typing speed: what one keystroke costs (ISC-89)

The baseline was taken before the ink look, on commit `d8bcb09a`. After the redesign, the same script on the same
machine must stay within **the slowest of the three baseline runs plus 10 percent**, for the median and for the
95th percentile, on both pages. Learn was the front page then; it is measured at `/learn` now, and the script reads `/` in
an older report as Learn.

| Page           | Run | Median  | 95th percentile | Load average, before to after |
| -------------- | --- | ------- | --------------- | ----------------------------- |
| `/` (Learn)    | 1   | 1.59 ms | 1.84 ms         | 9.7 to 13.2                   |
| `/` (Learn)    | 2   | 1.64 ms | 1.88 ms         | 12.3 to 11.2                  |
| `/` (Learn)    | 3   | 1.65 ms | 1.89 ms         | 13.2 to 15.3                  |
| `/read/john/1` | 1   | 1.69 ms | 1.87 ms         | 13.2 to 12.3                  |
| `/read/john/1` | 2   | 1.68 ms | 1.84 ms         | 11.2 to 13.2                  |
| `/read/john/1` | 3   | 1.68 ms | 1.90 ms         | 14.8 to 15.5                  |

2026-12-10, Chrome for Testing 159.0.8154.59, Apple M3 Ultra with 32 cores. The machine was shared and busy at the
time (a load of 10 to 15 on 32 cores), with no build running. The exact numbers are in
`fixtures/typing-speed-before.json`.

## Running it

A production build, and the production server on a port of its own with a scratch database. Every command runs from the
repo root, with Node 26 first on `PATH`.

```sh
npm run build

export NODE_ENV=production APP_URL=http://localhost:3951/ COOKIE_DOMAIN=localhost COOKIE_SECURE=false
export SERVER_PORT=3951 SERVER_PORT_WS=3952 MAIL_ACCOUNT= MAIL_KEY= MAIL_FROM_ADDRESS= MAIL_FROM_NAME=
export DATA_DIR="$(mktemp -d)" DATABASE_CLIENT=sqlite
export DATABASE_FILENAME="$DATA_DIR/db.sqlite"
node --no-deprecation --import @keybr/tsl packages/gutentype-server/lib/cli/initdb.ts
node --enable-source-maps root/index.js
```

Then, in another terminal, when no build or test is running:

```sh
bunx @puppeteer/browsers install chrome@159.0.8154.59 --path <a folder outside the repo>
bun packages/gutentype-tools/typing-speed.ts --chrome <the binary it printed> \
  --compare packages/gutentype-tools/fixtures/typing-speed-before.json
```

It takes about four minutes, prints each run, then `PASS` or `FAIL` for each number, and exits 1 on a failure.
Use the same Chrome on the same machine: another version is another baseline, and the script refuses to compare with it.
If a number fails, build `d8bcb09a` in a second checkout and
run the script on both builds within the same quarter hour before calling it a regression.

## Against the release before, on any machine (ISC-207)

The saved baseline above is of one machine. To compare on another one, make a paired report there: the release before and
this build take turns on a Read chapter, five pairs at 1440 and five at 390, this build with a mark chosen and in view.
It needs two production servers at once, and nothing else running while it measures:

1. This build, served on port 3951 as above.
2. The release before (tag `coach-r1`), in a checkout and with a `node_modules` of its own, built with `npm run build`
   and served in the same way with another `APP_URL`, `SERVER_PORT` and `SERVER_PORT_WS` (3961 and 3962 here) and a
   `DATA_DIR` and `DATABASE_FILENAME` of its own.

```sh
bun packages/gutentype-tools/typing-pairs.ts --chrome <binary> \
  --base http://localhost:3961 --head http://localhost:3951 --save <a file outside the repo>
```

It takes about fifteen minutes, prints each run, then `PASS` or `FAIL` for each number at each width, and exits 1 on a
failure. The file it saves is also the baseline of the flow that has the rest of ISC-207, Learn and the score page with
31,102 verses:

```sh
GUTENTYPE_TYPING_BASELINE=<that file> bun packages/gutentype-tools/flows.ts --chrome <binary> \
  --out <a folder outside the repo> --only coach-speed
```

It prints the milliseconds of Learn, of the score page and of a key press, on a pass too.

## What is measured

- **The keys.** The text on the screen, typed correctly, 160 ms apart with each key held 60 ms. The first 20 keys warm
  the page up; the next 200 are counted. Lessons and verses that end on the way roll into the next one, so the cost of
  finishing one is in the numbers. The keys are trusted input sent over the DevTools protocol, because Keybr's production
  build drops keys made by a script.
- **The browser.** A new headless Chrome with an empty profile for every run, at 1440 by 900.
- **From keydown.** The start of the `EventDispatch` trace event of type `keydown` on the page's main thread.
- **To commit.** The end of the first main-thread `Commit` trace event after that key's `input` event. `Commit` is the
  step where the main thread hands a finished frame (style, layout and paint already done) to the compositor, so it is
  the last thing the main thread does before the letter can appear. It is the first one after `input`, rather than after
  `keydown`, because the letter only changes in `input`. Later commits belong to the caret's 100 ms slide and are
  not counted.
- **Main-thread time.** The thread CPU time of every task between those two points (`tts` and `tdur` in the trace). The
  wait for the next frame is left out, because it depends on when in the 16.7 ms frame the key landed, and so is the time
  another program held the core, because the machine is shared. The script prints the wall-clock version of the same work
  beside it.

## What it does not see

- Raster and compositing run on other threads, so a glow, a blur or an overlay over the line being typed costs nothing
  here. ISC-89 rules those out by reading the styles.
- The wrong-key mark: every key typed is the right one.
- The script finds the text through the hidden `textarea` that takes the keys and the nearest `div[dir]` beside it
  (Keybr's `TextLines`). If the redesign replaces either, change `currentLine` in `lib/typing-speed.ts` and nothing else.
