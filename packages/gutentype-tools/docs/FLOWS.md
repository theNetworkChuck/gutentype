# What a person can do on the site (ISC-93)

The list of every page and state of the site before the ink look, taken on commit `d8bcb09a`. After the redesign each of
them still works, apart from the ones marked as leaving on purpose. This page is written by
`flows.ts --write-list` from `lib/flows.ts`; change that file, not this one.

Each entry's capture is `<entry>-1440.png` and `<entry>-390.png` in the folder given to `--out`. Captures are not tracked.

## Running it

A production build and server, as in `TYPING-SPEED.md`, then, from the repo root with Node 26 first on `PATH`:

```sh
bun packages/gutentype-tools/flows.ts --chrome <binary> --out <a folder outside the repo>
```

It visits every entry at both widths, checks what the entry's "Proof" says, takes the picture, prints `PASS` or `FAIL`, and
exits 1 when anything failed. A picture is taken even when the check failed. `--only <entry>` runs one entry. An entry
that cannot be set up fails by itself, and the rest still run; one asked for by name that cannot run at all stops the run
before it starts.

- After the redesign, add `--after`: it leaves out the entries that leave on purpose.
- The signed-in entry is left out unless you add `--sign-in`, with the server's `DATABASE_*` and `COOKIE_*` settings in the environment. It puts
  a sign-in link for `someone@example.com` in that database; use a scratch one. No email is sent.
- Where the redesign changes an element a step looks for, change the step in `lib/flows.ts` and say so; what the entry proves
  stays. The steps lean on the `data-gt` hooks, on the words on the page, on button titles, and on Keybr's typing area
  (a hidden `textarea` with a `div[dir]` of letters beside it).

## The seeded browser

Every entry that is not marked "new browser" starts with the same history, written into the page's own IndexedDB by
`lib/seed.ts` before the app opens:

- Read, in the BSB: the whole of John 1 (a finished chapter), John 5:1-2 (a chapter in progress, with the omitted 5:4 still
  ahead), and the whole of 3 John (a finished book).
- Learn: thirty lessons over ten days, getting faster. Six letters are learned, the seventh is being learned, the rest are locked.
  Profile has something in every chart.

To get the same state by hand, open the site **in a new browser profile, signed out**, paste this function's result into the
console, and reload. In a browser that already has typed verses or lessons it writes nothing and says so, because the seed
would replace some of the verses and mix its lessons into the person's own; `seedExpression(seed, { overHistory: true })` is
for a browser whose history may go. `bun -e` prints it with:

```sh
bun -e 'import { makeSeed, seedExpression } from "./packages/gutentype-tools/lib/seed.ts"; console.log(seedExpression(makeSeed(Date.now())))'
```

## The list

### front-challenge (new browser)

- **Address:** `/`
- **Reached by:** Open the address: in a browser that has never been here, and in one with forty days of typing.
- **A person can:** See how many verses the Bible has and how many are typed, press Start or Continue, open any of the 66 books, or go to Learn.
- **Proof:** The address stays `/` at both widths. The first heading, the number and the button are on the screen without scrolling. New: 31,086 verses and Start at John 1:1. Forty days in: 1,872 typed and Continue at Genesis 13:11. All 66 books are links, and the Learn button opens a lesson at `/learn`.
- **Capture:** `front-challenge-1440.png`, `front-challenge-390.png`

### front-challenge-phone (new browser)

- **Address:** `/, /read/john/1`
- **Reached by:** Open the address with nothing typed and press Start, then the verse. At 390 px it is a phone, with a finger.
- **A person can:** Type the first letter of John 1:1 two presses after landing, with no sign-in.
- **Proof:** The front page does not send a phone away. The first press opens John 1 at verse 1; after the second at most, the first letter typed is marked right.
- **Capture:** `front-challenge-phone-1440.png`, `front-challenge-phone-390.png`

### front-first-paint (new browser)

- **Address:** `/`
- **Reached by:** Open the address signed out, before the app is here; then with it. First with nothing typed, then with forty days of typing in this browser.
- **A person can:** Look at the page from the first moment, and see nothing jump and no number that is not theirs.
- **Proof:** On the server's page no number, translation or mark is shown: the line under it says "Counting verses", the books have a dashed outline, and the button says "All books". The heading, the number, the counts, the button and all 66 books stand on the same pixels when the app takes over; on a phone, for a person with nothing typed only, whose words take a line more.
- **Capture:** `front-first-paint-1440.png`, `front-first-paint-390.png`

### front-signed-in (signed in)

- **Address:** `/`
- **Reached by:** Sign in with 67 verses typed, the last one John 5:2, and open the front page before the app is here; then with it.
- **A person can:** Read their own count and go on from the first moment.
- **Proof:** The server's page says 67 of 31,086 verses typed and Continue at John 5:3, a link to John 5. The app says the same, and nothing moves when it takes over.
- **Capture:** `front-signed-in-1440.png`, `front-signed-in-390.png`

### any-order (new browser)

- **Address:** `/read/{book}, /read/{book}/{chapter}`
- **Reached by:** With nothing typed, open every book from the front page, and a chapter in the middle of each.
- **A person can:** Type any chapter of any book, in any order.
- **Proof:** All 66 books and all their chapters answer 200. The chapter opened in each book has a verse to type, and no page says that another book or chapter comes first.
- **Capture:** `any-order-1440.png`, `any-order-390.png`

### continue

- **Address:** `/, /read/{book}/{chapter}`
- **Reached by:** Press Continue on the front page, the last verse typed being John 5:2; then press Start with nothing typed.
- **A person can:** Go on at the next verse not typed yet, without looking for it.
- **Proof:** The button says Continue at John 5:3 and the caret is on verse 3. With nothing typed it says Start at John 1:1 and the caret is on verse 1.
- **Capture:** `continue-1440.png`, `continue-390.png`

### engine-no-model (new browser)

- **Address:** `/learn`
- **Reached by:** Open Learn signed out. The check runs the engine in this browser with a simulated Read history of each translation.
- **A person can:** Be told what to work on with the network disconnected.
- **Proof:** In Chrome the engine names the one planted weak spot and the five words that cost most, in each translation, with no network attempts and no model credential setting in server source.
- **Capture:** `engine-no-model-1440.png`, `engine-no-model-390.png`

### learn-first-frame (new browser)

- **Address:** `/learn`
- **Reached by:** Open the address with scripts off: what the server sends.
- **A person can:** Read what the site is and follow the links in the page and the footer.
- **Proof:** The server's own `main` is there with words in it, before any script runs.
- **Capture:** `learn-first-frame-1440.png`, `learn-first-frame-390.png`

### chapter-first-frame (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Open the address with scripts off.
- **A person can:** Read the whole chapter without scripts.
- **Proof:** The chapter's words are in the server's page.
- **Capture:** `chapter-first-frame-1440.png`, `chapter-first-frame-390.png`

### learn-new (new browser)

- **Address:** `/learn`
- **Reached by:** Open the address in a browser that has never been here. At 390 px, through the nav's Learn.
- **A person can:** Read the one line about the site, press Start typing, see the six starting letters and the keyboard.
- **Proof:** Start typing puts the keys into the lesson; no tour opens by itself; with no results yet the offer is John 1:1.
- **Capture:** `learn-new-1440.png`, `learn-new-390.png`

### learn-phone (new browser)

- **Address:** `/learn`
- **Reached by:** Open the address on a screen narrower than 640 px.
- **A person can:** Stay on Learn, with a note that it is made for a real keyboard and a link to Read.
- **Proof:** The address stays `/learn` at both widths. The note and its link to Read show at 390 px and not at 1440 px.
- **Capture:** `learn-phone-1440.png`, `learn-phone-390.png`

### learn-typed

- **Address:** `/learn`
- **Reached by:** With thirty lessons behind you, press Start typing and type: eight letters right, one wrong key, then the right one, then four more.
- **A person can:** Type the lesson. Letters right and letters typed after a miss look different; the keyboard shows the next key. Ten seconds without a key, Escape, or leaving the window starts the lesson over.
- **Proof:** Twelve letters are marked right and one as typed after a miss. A wrong key leaves the caret where it is.
- **Capture:** `learn-typed-1440.png`, `learn-typed-390.png`

### learn-readouts

- **Address:** `/learn`
- **Reached by:** With thirty lessons behind you, open Learn.
- **A person can:** Read speed, accuracy and the lesson's score with the change since the last lesson, the Gutentype score, all 26 letters (open, being learned, locked), the letter being worked on, the accuracy streak and the daily goal.
- **Proof:** Every one of those rows has its numbers.
- **Capture:** `learn-readouts-1440.png`, `learn-readouts-390.png`

### learn-finished-lesson

- **Address:** `/learn`
- **Reached by:** Type a lesson to its end.
- **A person can:** Go straight on: the next lesson appears and the numbers move. A top speed or a top score shows a trophy for a moment.
- **Proof:** The text changes, the streak counts 31 lessons, and the Top speed trophy appears.
- **Capture:** `learn-finished-lesson-1440.png`, `learn-finished-lesson-390.png`

### learn-paused

- **Address:** `/learn`
- **Reached by:** Type three letters, then click beside the lesson.
- **A person can:** Click the lesson or press Enter to take it up again from its start.
- **Proof:** The text blurs, a message says how to go on and two hands show on the keyboard; a click on the text takes all that away and no letter is marked.
- **Capture:** `learn-paused-1440.png`, `learn-paused-390.png`

### learn-key-details

- **Address:** `/learn`
- **Reached by:** Point at a letter in the row of all letters and wait.
- **A person can:** See that letter's speed, its history and how soon it will be learned.
- **Proof:** A popup with the letter's last speed and a chart opens, and closes when the pointer leaves.
- **Capture:** `learn-key-details-1440.png`, `learn-key-details-390.png`

### learn-view-compact

- **Address:** `/learn`
- **Reached by:** Press the Switch layout button once.
- **A person can:** Type on a bigger line with the numbers above it and no keyboard.
- **Proof:** The practice text grows, and the choice survives a reload.
- **Capture:** `learn-view-compact-1440.png`, `learn-view-compact-390.png`

### learn-view-bare

- **Address:** `/learn`
- **Reached by:** Press the Switch layout button twice. A third press comes back to the first view.
- **A person can:** Type on the biggest line with nothing else around it.
- **Proof:** The practice text grows again; three presses come back round.
- **Capture:** `learn-view-bare-1440.png`, `learn-view-bare-390.png`

### learn-move-and-zoom

- **Address:** `/learn`
- **Reached by:** On a wide window, turn the mouse wheel over the keyboard, then drag it.
- **A person can:** Make the keyboard, or the text, bigger or smaller and put it anywhere; it stays so until the page is loaded again. Alt + click puts it back.
- **Proof:** The keyboard is scaled to 1.1 and moved by 60 pixels; Alt + click undoes both.
- **Capture:** `learn-move-and-zoom-1440.png`, `learn-move-and-zoom-390.png`

### learn-controls

- **Address:** `/learn`
- **Reached by:** Type a few letters, then press Reset lesson; press Skip lesson.
- **A person can:** Start the lesson over (also Ctrl + Left Arrow) or take another one (also Ctrl + Right Arrow).
- **Proof:** Reset clears the typed letters; skip changes the text.
- **Capture:** `learn-controls-1440.png`, `learn-controls-390.png`

### learn-tour

- **Address:** `/learn`
- **Reached by:** Press the guided tour button.
- **A person can:** Read what each part of the practice screen is, slide by slide.
- **Proof:** The first slide opens, and Next goes to another.
- **Capture:** `learn-tour-1440.png`, `learn-tour-390.png`

### practice-settings

- **Address:** `/learn`
- **Reached by:** Press the Settings button on Learn.
- **A person can:** Pick guided lessons or your own text, the speed goal, the daily goal, typing help, the typing font, the space mark, the caret's shape and movement, sounds, the keyboard layout and its picture; Reset or Done.
- **Proof:** The block caret and the bar space mark are kept: after Done and a reload the settings still have them chosen.
- **Capture:** `practice-settings-1440.png`, `practice-settings-390.png`

### practice-settings-custom-text

- **Address:** `/learn`
- **Reached by:** In the practice settings, press Custom text.
- **A person can:** Paste your own text to type, or take one of the samples.
- **Proof:** The sample sentence is the lesson after Done and after a reload.
- **Capture:** `practice-settings-custom-text-1440.png`, `practice-settings-custom-text-390.png`

### practice-settings-fonts

- **Address:** `/learn`
- **Reached by:** In the practice settings, open the Font menu.
- **A person can:** Pick the font the lesson is typed in, each shown in itself.
- **Proof:** The picked font (Roboto Mono) is the font of the lesson after Done and after a reload.
- **Capture:** `practice-settings-fonts-1440.png`, `practice-settings-fonts-390.png`

### fullscreen

- **Address:** `/learn`
- **Reached by:** Press the full-screen button in the nav. It is on every page.
- **A person can:** Fill the screen with the page's main part; press again to come back.
- **Proof:** The browser reports a full-screen element, and the button now offers to leave.
- **Capture:** `fullscreen-1440.png`, `fullscreen-390.png`

### theme-menu (leaves on purpose)

- **Address:** `/learn`
- **Reached by:** Press the light and dark button in the nav.
- **A person can:** Pick one of Keybr's colour themes, or design one.
- **Proof:** The menu lists the themes.
- **Capture:** `theme-menu-1440.png`, `theme-menu-390.png`

### site-font-menu (leaves on purpose)

- **Address:** `/learn`
- **Reached by:** Press the font button in the nav.
- **A person can:** Pick the font of the whole site.
- **Proof:** The menu lists the fonts.
- **Capture:** `site-font-menu-1440.png`, `site-font-menu-390.png`

### read-index

- **Address:** `/read`
- **Reached by:** Press Read in the nav.
- **A person can:** See all 66 books, John first, each with its chapters done, and open one.
- **Proof:** 66 books across Old and New Testament shelves; John leads in the top card with 1 of 21 chapters done, 3 John is done, and the translation is named.
- **Capture:** `read-index-1440.png`, `read-index-390.png`

### book

- **Address:** `/read/john`
- **Reached by:** Press John on the Read page.
- **A person can:** See the book's speed, accuracy, chapters and verses done; continue; open any chapter.
- **Proof:** Chapter 1 is done, chapter 5 is 2 of 46 verses, the rest are not started, and the offer is John 5:3, as on Read.
- **Capture:** `book-1440.png`, `book-390.png`

### book-not-started

- **Address:** `/read/ruth`
- **Reached by:** Press a book not typed yet.
- **A person can:** Start the book.
- **Proof:** It offers Start Ruth and shows no speed yet.
- **Capture:** `book-not-started-1440.png`, `book-not-started-390.png`

### chapter

- **Address:** `/read/john/5`
- **Reached by:** Open a chapter part-way through, and type the start of its next verse with one wrong key.
- **A person can:** Read the chapter, type the current verse, press any verse's number to type that one, see each finished verse's speed and accuracy.
- **Proof:** Verses 1 and 2 are typed, 3 is current, 4 is omitted, 5 and on are upcoming; twelve letters of verse 3 are right and one came after a miss.
- **Capture:** `chapter-1440.png`, `chapter-390.png`

### chapter-wrong-key

- **Address:** `/read/john/5`
- **Reached by:** Type six letters of the current verse, then press a wrong key and stop.
- **A person can:** Press the right key and go on.
- **Proof:** The caret stays on the seventh letter. Before the redesign nothing else on the screen says the key was wrong.
- **Capture:** `chapter-wrong-key-1440.png`, `chapter-wrong-key-390.png`

### chapter-resume

- **Address:** `/read/john/5`
- **Reached by:** Type verse 3 to its end, then reload the page.
- **A person can:** Pick up at the next verse: the omitted verse 4 is stepped over.
- **Proof:** Verse 3 is typed with its speed, and verse 5 is current, before and after the reload.
- **Capture:** `chapter-resume-1440.png`, `chapter-resume-390.png`

### chapter-touch

- **Address:** `/read/john/5`
- **Reached by:** On a phone or a tablet, tap the current verse and type it to its end, then tap another verse's number.
- **A person can:** Type verse after verse with the on-screen keyboard up: one tap is enough for the chapter.
- **Proof:** The box that takes the keys is the same one all along and never loses them, for a phone closes its keyboard when that box goes away. Each next verse starts with no letter marked.
- **Capture:** `chapter-touch-1440.png`, `chapter-touch-390.png`

### chapter-paused

- **Address:** `/read/john/5`
- **Reached by:** Type three letters of the current verse, then click beside it.
- **A person can:** Click the verse or press Enter to go on.
- **Proof:** The verse says how to go on; a click on it puts the keys back into the verse.
- **Capture:** `chapter-paused-1440.png`, `chapter-paused-390.png`

### chapter-pick-verse

- **Address:** `/read/john/5`
- **Reached by:** Press the number of another verse.
- **A person can:** Type that verse instead.
- **Proof:** Verse 10 becomes the current one. Before the redesign the first press often misses: it takes the caret out of the current verse, which grows by a line and moves the page under the pointer.
- **Capture:** `chapter-pick-verse-1440.png`, `chapter-pick-verse-390.png`

### chapter-done

- **Address:** `/read/john/1`
- **Reached by:** Open a chapter typed to its end.
- **A person can:** Read it, go to the next chapter, or press a number to type a verse again.
- **Proof:** It says John 1 is done, every verse carries its numbers, and Next chapter opens John 2.
- **Capture:** `chapter-done-1440.png`, `chapter-done-390.png`

### book-finished

- **Address:** `/read/3-john`
- **Reached by:** Open a finished book.
- **A person can:** See its card, download the card as a picture, copy or read its link.
- **Proof:** Download the card saves a 1200 by 630 PNG named for the book, the translation and the day (saved beside this capture), and the link is `/share` with the card's eight fields, `pack, book, wpm, acc, date, typed, total, books`, and nothing else.
- **Capture:** `book-finished-1440.png`, `book-finished-390.png`

### book-finished-chapter

- **Address:** `/read/3-john/1`
- **Reached by:** Open the last chapter of a finished book.
- **A person can:** See the same card above the verses.
- **Proof:** The card is on the page.
- **Capture:** `book-finished-chapter-1440.png`, `book-finished-chapter-390.png`

### share (new browser)

- **Address:** `/share?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10`
- **Reached by:** Open the link someone copied from their card.
- **A person can:** See their card, download it, and start a book.
- **Proof:** The card shows John, 52 wpm, 97% and the date; `/share.png` with the same fields answers a PNG.
- **Capture:** `share-1440.png`, `share-390.png`

### share-picture (new browser)

- **Address:** `/share.png?pack=bsb&book=john&wpm=52&acc=97&date=2026-12-10`
- **Reached by:** What a chat app shows when the link is pasted.
- **A person can:** Nothing: it is a picture.
- **Proof:** A 1200 by 630 PNG.
- **Capture:** `share-picture-1440.png`, `share-picture-390.png`

### typing-test

- **Address:** `/typing-test`
- **Reached by:** Press Typing Test in the nav and start typing.
- **A person can:** Type a passage from the chosen translation for a time or a length picked at the top; see time, letters, accuracy and speed as you go; open the settings.
- **Proof:** Ten letters are marked right and the counter runs.
- **Capture:** `typing-test-1440.png`, `typing-test-390.png`

### typing-test-report

- **Address:** `/typing-test`
- **Reached by:** Pick 15 seconds, type until the time is up.
- **A person can:** Read the speed and accuracy and how they compare with others, watch the replay, see the keys and the chart, take the next test.
- **Proof:** The report shows a speed, and Next test opens another passage.
- **Capture:** `typing-test-report-1440.png`, `typing-test-report-390.png`

### typing-test-settings

- **Address:** `/typing-test`
- **Reached by:** Press the settings button on the Typing Test.
- **A person can:** Pick the text and the typing settings.
- **Proof:** The settings have a Text tab and a Typing tab.
- **Capture:** `typing-test-settings-1440.png`, `typing-test-settings-390.png`

### layouts

- **Address:** `/layouts`
- **Reached by:** Press Layouts in the nav.
- **A person can:** Compare keyboard layouts by picture and numbers; design one.
- **Proof:** The layouts are drawn, and Design a custom layout opens the designer.
- **Capture:** `layouts-1440.png`, `layouts-390.png`

### layouts-designer

- **Address:** `/layouts`
- **Reached by:** Press Design a custom layout.
- **A person can:** Move letters around a keyboard and keep the result.
- **Proof:** The designer opens.
- **Capture:** `layouts-designer-1440.png`, `layouts-designer-390.png`

### profile

- **Address:** `/profile`
- **Reached by:** Press Profile in the nav, with thirty lessons behind you.
- **A person can:** Read all-time and today's numbers, streaks, speed, per-letter charts, histograms beside other people's, the calendar; pick letters and smoothing; hide the explanations; download or delete the data.
- **Proof:** 30 lessons, 46.0 top speed, and at least five charts drawn.
- **Capture:** `profile-1440.png`, `profile-390.png`

### profile-empty (new browser)

- **Address:** `/profile`
- **Reached by:** Press Profile in a browser that has never typed.
- **A person can:** Learn that there is nothing to show yet.
- **Proof:** The page opens without an error.
- **Capture:** `profile-empty-1440.png`, `profile-empty-390.png`

### help (new browser)

- **Address:** `/help`
- **Reached by:** Press Help in the nav.
- **A person can:** Read how Learn, Read and the Typing Test work.
- **Proof:** The page says so.
- **Capture:** `help-1440.png`, `help-390.png`

### translations (new browser)

- **Address:** `/translations`
- **Reached by:** Press Translations in the footer.
- **A person can:** Read each translation's licence and source, and switch.
- **Proof:** The BSB is in use and the KJV can be picked.
- **Capture:** `translations-1440.png`, `translations-390.png`

### translations-kjv

- **Address:** `/translations`
- **Reached by:** Press Use the King James Version.
- **A person can:** Type the KJV in Learn, Read and the Typing Test.
- **Proof:** The KJV is in use, the footer names it, and after a reload John 5:4 is a verse to type. The marks and the chapter's count are each translation's own, so John 5 says 0 of 47 in the KJV after two verses typed in the BSB; where typing goes on, and the whole-Bible count, take the verses typed in either.
- **Capture:** `translations-kjv-1440.png`, `translations-kjv-390.png`

### chapter-kjv

- **Address:** `/read/john/5`
- **Reached by:** Switch to the KJV, then open John 5.
- **A person can:** Type verse 4, which the BSB leaves out.
- **Proof:** Verse 3 is current, after the two typed in the BSB, and no verse is omitted.
- **Capture:** `chapter-kjv-1440.png`, `chapter-kjv-390.png`

### public-ranking (new browser)

- **Address:** `/leaderboard`
- **Reached by:** Open the leaderboard while signed out.
- **A person can:** Read listed best scores without sending a name or score.
- **Proof:** Only name, score and place are public. There is no viewer row. When the spread is available its counts reproduce every listed place.
- **Capture:** `public-ranking-1440.png`, `public-ranking-390.png`

### leaderboard-route (new browser)

- **Address:** `/leaderboard`
- **Reached by:** Press Leaderboard in the top bar of the front page while signed out; on a phone, in the Menu.
- **A person can:** See the all-time leaderboard without signing in.
- **Proof:** The server answers at `/leaderboard` and `/de/leaderboard`. The browser shows Leaderboard and Best scores ever.
- **Capture:** `leaderboard-route-1440.png`, `leaderboard-route-390.png`

### privacy-keystrokes (new browser)

- **Address:** `/privacy`
- **Reached by:** Follow Privacy in the footer of the front page.
- **A person can:** Find out what Read saves and who can see a score.
- **Proof:** The page explains consent, identifying key timings, repeated verses, mistakes, public names and scores, and what deletion removes.
- **Capture:** `privacy-keystrokes-1440.png`, `privacy-keystrokes-390.png`

### privacy (new browser)

- **Address:** `/privacy`
- **Reached by:** Press Privacy in the footer.
- **A person can:** Read what is kept.
- **Proof:** The page says so.
- **Capture:** `privacy-1440.png`, `privacy-390.png`

### donate (new browser)

- **Address:** `/donate`
- **Reached by:** Press Donate in the footer.
- **A person can:** Read that donations are not open yet.
- **Proof:** The page says so.
- **Capture:** `donate-1440.png`, `donate-390.png`

### account (new browser)

- **Address:** `/account`
- **Reached by:** Press Sign in in the nav.
- **A person can:** Give a birth year to go on to signing in.
- **Proof:** It asks for a birth year, and says so when it is not one.
- **Capture:** `account-1440.png`, `account-390.png`

### account-doors (new browser)

- **Address:** `/account`
- **Reached by:** Give the birth year 1990 and tick I agree.
- **A person can:** Sign in with Google or with a link by email.
- **Proof:** Both doors are shut until the consent sentence is ticked, and open after it.
- **Capture:** `account-doors-1440.png`, `account-doors-390.png`

### account-under-13 (new browser)

- **Address:** `/account`
- **Reached by:** Give a birth year less than 13 years ago.
- **A person can:** Keep typing without an account.
- **Proof:** It says accounts are for 13 and older and links back to typing.
- **Capture:** `account-under-13-1440.png`, `account-under-13-390.png`

### sign-in-confirm (new browser)

- **Address:** `/login/{token}`
- **Reached by:** Open the link in the sign-in email.
- **A person can:** Press Sign in. Opening the link alone signs nobody in.
- **Proof:** The page has one button that posts the token back.
- **Capture:** `sign-in-confirm-1440.png`, `sign-in-confirm-390.png`

### sign-in-used-link (new browser)

- **Address:** `/login/{token}`
- **Reached by:** Press Sign in on a link that was already used or is too old.
- **A person can:** Read why, and start over.
- **Proof:** The server's error page says the link was used or is more than 15 minutes old. The ISC-178 server test in `signin.test.ts` checks that the old link still returns 403 when a stalled save fails after account deletion and sign-in with a replacement link.
- **Capture:** `sign-in-used-link-1440.png`, `sign-in-used-link-390.png`

### sign-in-mail-retry (new browser)

- **Address:** `/account`
- **Reached by:** Give a birth year and agree while the first two checks for email sign-in fail.
- **A person can:** Use Google while waiting, then sign in by email on the same page.
- **Proof:** Google stays visible through two failed checks. Only the third answer enables email, with consent still checked and no reload.
- **Capture:** `sign-in-mail-retry-1440.png`, `sign-in-mail-retry-390.png`

### sign-in-double-press (new browser, signed in)

- **Address:** `/login/{token}`
- **Reached by:** Press Sign in twice, fast, on a good link.
- **A person can:** End signed in, as after one press.
- **Proof:** Two presses within 100 ms both reach the server, and the account page opens signed in with no error text.
- **Capture:** `sign-in-double-press-1440.png`, `sign-in-double-press-390.png`

### sign-in-slow-network (new browser, signed in)

- **Address:** `/login/{token}`
- **Reached by:** Press Sign in twice on a good link, on a slow network.
- **A person can:** Read words the whole time, and end signed in.
- **Proof:** With 1.5 s to the server and presses 700 ms apart, the account page is never blank for half a second, and ends signed in.
- **Capture:** `sign-in-slow-network-1440.png`, `sign-in-slow-network-390.png`

### account-signed-in (signed in)

- **Address:** `/account`
- **Reached by:** Press Sign in on a good link.
- **A person can:** See the address signed in with, sign out, delete the account.
- **Proof:** It says who is signed in, the nav shows the account's name in place of Sign in, and the seeded reading progress reached the account.
- **Capture:** `account-signed-in-1440.png`, `account-signed-in-390.png`

### switched-off (new browser)

- **Address:** `/multiplayer`
- **Reached by:** Type an address Gutentype switched off: also `/high-scores`, `/privacy-policy`, `/terms-of-service`.
- **A person can:** Start over from the home page.
- **Proof:** All four answer 404 with the server's error page.
- **Capture:** `switched-off-1440.png`, `switched-off-390.png`

### server-error-page (new browser)

- **Address:** `/read/nope`
- **Reached by:** Type the address of a book that does not exist. `/read/john/99` is the same.
- **A person can:** Start over from the home page.
- **Proof:** 404 with the server's own error page.
- **Capture:** `server-error-page-1440.png`, `server-error-page-390.png`

### unknown-address (new browser)

- **Address:** `/nope`
- **Reached by:** Type an address no page has.
- **A person can:** Start over from the home page.
- **Proof:** 404 with the server's error page in HTML for a browser, and 404 plain text for bare fetch.
- **Capture:** `unknown-address-1440.png`, `unknown-address-390.png`

### not-found-in-app (new browser)

- **Address:** `/multiplayer`
- **Reached by:** Come to a switched-off address inside the running app (the Back button can do it); the server is not asked.
- **A person can:** Go to typing practice.
- **Proof:** It says Page not found.
- **Capture:** `not-found-in-app-1440.png`, `not-found-in-app-390.png`

### locale (new browser)

- **Address:** `/de/read`
- **Reached by:** Put a language in front of an address.
- **A person can:** Use Keybr's pages in that language; Gutentype's own words stay English.
- **Proof:** The page opens, the nav's Keybr pages are in German, and its links stay under `/de`.
- **Capture:** `locale-1440.png`, `locale-390.png`

### typing-line (new browser)

- **Address:** `/learn, /read/john/1, /typing-test`
- **Reached by:** Type through a mistake on Learn, Read and the Typing Test in Night and Kraft.
- **A person can:** Follow a light block that jumps, with no dots between words.
- **Proof:** All three lines dim typed letters, underline only the correction once and add no motion. The legend matches.
- **Capture:** `typing-line-1440.png`, `typing-line-390.png`

### typing-line-gray (new browser)

- **Address:** `/learn, /read/john/1`
- **Reached by:** In grayscale, mistype one letter of John 1:1 and correct it in both skins.
- **A person can:** Tell the wrong key, cursor, upcoming, typed and corrected letters apart without hue.
- **Proof:** The wrong key has a double box. The ordinary cursor is filled, the correction has one line and the captured words differ in brightness.
- **Capture:** `typing-line-gray-1440.png`, `typing-line-gray-390.png`

### typing-line-previews (new browser)

- **Address:** `/learn, /typing-test`
- **Reached by:** Open both Text appearance examples, change the cursor, then finish a 100-character test with a correction.
- **A person can:** See the same marks in settings, during typing and in Replay.
- **Proof:** Both skins show quiet marks and plain spaces. The examples switch between a jumping block and a sliding line. Replay underlines the correction once.
- **Capture:** `typing-line-previews-1440.png`, `typing-line-previews-390.png`

### typing-line-forced (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Use a contrast theme, type part of John 1 and correct a wrong key.
- **A person can:** Follow the cursor and tell progress from a correction even when the browser replaces the colors.
- **Proof:** Typed letters have dots, corrections a solid underline and upcoming letters no mark. The cursor has a single outline and a wrong key has a double one.
- **Capture:** `typing-line-forced-1440.png`, `typing-line-forced-390.png`

### account-two-tabs (new browser, signed in)

- **Address:** `/account`
- **Reached by:** Sign in with a day typed and do not agree yet. In a second tab of the same browser follow another person's sign-in link, on a connection so slow that no script of that page has run.
- **A person can:** Press I agree in the first tab, read that the page is out of date, and load it again.
- **Proof:** The first person's day is not stored for the second one, neither then nor after the second page has run and its person has agreed. The first tab says that the browser is no longer signed in as its person; loaded again, it shows the second one.
- **Capture:** `account-two-tabs-1440.png`, `account-two-tabs-390.png`

### challenge-sync (new browser, signed in)

- **Address:** `/account`
- **Reached by:** Sign in on two browsers with one account that agreed to the sentence before it named days, with days typed on both.
- **A person can:** Read the sentence, agree, and find the same days and the same daily goal on the other browser.
- **Proof:** No day leaves the browser before I agree is pressed. Then both browsers hold the same days, the larger minutes for a day they share, and the same goal and verse, and Profile shows the same calendar and the same three numbers in both; the second is not asked. With no connection, signing out of one says that today's typing has not reached the account and erases nothing; with one, it sends that first, leaves none of the days there, and the other page shows it without a reload. Deleting the account removes them from the server.
- **Capture:** `challenge-sync-1440.png`, `challenge-sync-390.png`

### lead-counter-fits (new browser)

- **Address:** `/read`
- **Reached by:** Nothing to press: the check puts the front page's counter in the band, at 1440 and at four phone widths (390, 375, 360, 320), in both skins.
- **A person can:** Read the whole number of verses and the two lines under it.
- **Proof:** The letters of all three lines end inside the band's padding, for a new person, 40 days in, all of KJV and the widest count from 1 to 31,102, found by measuring each one. At 1440 the number is 176 px tall.
- **Capture:** `lead-counter-fits-1440.png`, `lead-counter-fits-390.png`

### profile-bible

- **Address:** `/profile`
- **Reached by:** Press Profile in the nav, with 67 verses typed.
- **A person can:** See how much of the whole Bible is typed, by testament and by book, and show the books not started yet.
- **Proof:** 67 of 31,086; the started books are John, half-marked, and 3 John, ticked; Show all lists 66 books in Bible order whose verses sum to the testaments and to the whole.
- **Capture:** `profile-bible-1440.png`, `profile-bible-390.png`

### profile-bible-new (new browser)

- **Address:** `/profile`
- **Reached by:** Press Profile in a browser that has never typed.
- **A person can:** See the whole Bible still to type.
- **Proof:** 0 of 31,086, and no book started in either testament.
- **Capture:** `profile-bible-new-1440.png`, `profile-bible-new-390.png`

### profile-streak (new browser)

- **Address:** `/profile`
- **Reached by:** Press Profile in the nav, sixty-six days after records began, with days typed on fifty-nine of them.
- **A person can:** See each day of the last twelve weeks as goal met, typed but short, or no typing, and the current streak, the longest and the days met; go from day to day with the arrow keys and read each one's date and state.
- **Proof:** 81 days up to today, 53 of them met, 6 short and 22 without typing, the 15 from before records began among those; 12 days in a row, 14 the longest, 53 in total. Tab reaches the calendar, and each arrow key's day is written out under it with its date and its state.
- **Capture:** `profile-streak-1440.png`, `profile-streak-390.png`

### profile-streak-goal-off (new browser)

- **Address:** `/profile`
- **Reached by:** The same days, with the daily goal set to zero.
- **A person can:** See the days typed.
- **Proof:** The calendar has the same days; no streak and no number is shown, and nothing says a day was short.
- **Capture:** `profile-streak-goal-off-1440.png`, `profile-streak-goal-off-390.png`

### profile-streak-new (new browser)

- **Address:** `/profile`
- **Reached by:** Press Profile in a browser that has never typed.
- **A person can:** See twelve empty weeks.
- **Proof:** Every day says no typing, the days from before records began too; 0, 0 and 0.
- **Capture:** `profile-streak-new-1440.png`, `profile-streak-new-390.png`

### account-out-of-date (new browser, signed in)

- **Address:** `/account`
- **Reached by:** Leave the account page open while the site is updated, so that it asks without what the server now wants, and press Delete account.
- **A person can:** Read that the page is out of date and that nothing was deleted, load it again, and delete the account.
- **Proof:** The refused request is one without the account's name. The page says it is out of date and that the account was not deleted, and it was not; loaded again, Delete account deletes it.
- **Capture:** `account-out-of-date-1440.png`, `account-out-of-date-390.png`

### account-sign-out-address (new browser, signed in)

- **Address:** `/auth/logout`
- **Reached by:** Signed in with a day typed, type the sign-out address by hand.
- **A person can:** End signed out, with the account's days still in the browser, unseen, and find them again after signing in.
- **Proof:** After it the browser's database still has every day of the account, put away, one that was never sent included, and signing in brings them back; the Sign out button then leaves none. A link to it on another site signs nobody out and takes no day. A session that only runs out leaves the day there, also when a link on another site or the person then opens the sign-out address, and it is back after signing in.
- **Capture:** `account-sign-out-address-1440.png`, `account-sign-out-address-390.png`

### signed-out-capture (new browser)

- **Address:** `/leaderboard`
- **Reached by:** Signed out, type two verses in Read, type in Learn, then open Profile, Account, the front page and the leaderboard.
- **A person can:** Do all of that without the site hearing how you type.
- **Proof:** Every request the browser makes on the way is captured. None has a body, an account, a session cookie or a query on an API address, none goes to another site, none asks for an account's records, and nothing but the anonymous counter pings is posted.
- **Capture:** `signed-out-capture-1440.png`, `signed-out-capture-390.png`

### account-keystrokes (new browser, signed in)

- **Address:** `/account`
- **Reached by:** Sign in with an account that agreed before the sentence named keystrokes.
- **A person can:** Read what would be kept, agree, and choose a name for the leaderboard.
- **Proof:** No keystroke is sent before I agree is pressed, and the card does not come back after it. The name starts empty, a refused one shows the server's reason with the name still in the field, and an accepted one is shown. All of it in Night, Kraft and grayscale.
- **Capture:** `account-keystrokes-1440.png`, `account-keystrokes-390.png`

### keys-line-signed-out (new browser)

- **Address:** `/learn`
- **Reached by:** Signed out, open Learn with a book typed in Read.
- **A person can:** Read where the keystrokes are.
- **Proof:** The line says they stay in this browser and that signing in can keep them, and nothing is sent.
- **Capture:** `keys-line-signed-out-1440.png`, `keys-line-signed-out-390.png`

### keys-line-agree (new browser, signed in)

- **Address:** `/learn`
- **Reached by:** Type in Read signed out, sign in with a link, open Learn and press I agree.
- **A person can:** Send the keystrokes to the account and see that they are saved.
- **Proof:** Nothing is sent before the press. The score says why it has no rank until then. After it the line says Saved to your account, also after a reload.
- **Capture:** `keys-line-agree-1440.png`, `keys-line-agree-390.png`

### learn-keys-line (new browser, signed in)

- **Address:** `/learn`
- **Reached by:** Open Learn across all four keystroke-line states (signed out, ask, waiting, saved) and open the front page as a beginner still on the letters.
- **A person can:** See where keystrokes live in every state, send them on I agree, and reach Account when still on the letters.
- **Proof:** All four states show their line; nothing is sent before I agree; after the press the server holds the browser's records; a beginner still gets Keybr's lessons and the score readout points at /account.
- **Capture:** `learn-keys-line-1440.png`, `learn-keys-line-390.png`

### coach-no-wait (new browser)

- **Address:** `/learn`
- **Reached by:** Seed typists of 1, 12, 99 and 530 verses past the letters and open Learn.
- **A person can:** Read speed, accuracy, score and a verdict from the first verse with what each rests on.
- **Proof:** All four counts show speed, accuracy, score, verdict and verse count; neither old waiting string appears.
- **Capture:** `coach-no-wait-1440.png`, `coach-no-wait-390.png`

### coach-note (new browser)

- **Address:** `/learn`
- **Reached by:** Seed 530 verses past the letters and open Learn.
- **A person can:** Read the coach's note, score with Why it moved link, next-chapter button, and four closed rows.
- **Proof:** The note, score, button and four closed rows in his order appear at the top; [data-row='work'] summary has 2 grid columns at 390 and 3 at 1440. At 390 by 844 the last closed row ends inside the first screen, also with the longest note there is.
- **Capture:** `coach-note-1440.png`, `coach-note-390.png`

### coach-doing (new browser)

- **Address:** `/learn#now`
- **Reached by:** Open the How you're doing row on Learn with 530 seeded verses.
- **A person can:** Compare today and the last 7 days against usual speed, accuracy and missed keys in every 100.
- **Proof:** Three columns with the number of verses behind each, and missed keys in every 100, today's and the usual, which point the way their word says. For typists who were faster with more misses, the same, and slower with fewer misses today, each comparison says so with a word and a shape together, and up and down have two shapes.
- **Capture:** `coach-doing-1440.png`, `coach-doing-390.png`

### coach-chart (new browser)

- **Address:** `/learn#chart`
- **Reached by:** Open the How you're improving row on Learn with 530 seeded verses.
- **A person can:** Read every verse plotted with 10- and 100-verse lines, move the reading line with arrow keys, and read five bests.
- **Proof:** 530 points in each plot, those under the scale said in words, two rolling lines named in words and drawn differently, and the five bests with the values and dates worked out from the seeded rows. Each arrow key moves the reading line to the next verse, and the line under the chart says its name, date and numbers.
- **Capture:** `coach-chart-1440.png`, `coach-chart-390.png`

### coach-chapters (new browser)

- **Address:** `/learn#chart`
- **Reached by:** Open Every chapter in numbers inside How you're improving with 530 seeded verses.
- **A person can:** Read every finished chapter's speed, accuracy and numbers, newest first.
- **Proof:** Table rows list finished chapters newest first with Acts 13 first.
- **Capture:** `coach-chapters-1440.png`, `coach-chapters-390.png`

### coach-work (new browser)

- **Address:** `/learn#work`
- **Reached by:** Open What to work on with a planted weak spot and with flat typing.
- **A person can:** See each spot's cost, was and now, reason, and drill button, or the nothing-worse line.
- **Proof:** Planted spot lists cost and reason with a drill link (at most 5 items); flat typing still offers a drill.
- **Capture:** `coach-work-1440.png`, `coach-work-390.png`

### coach-early (new browser)

- **Address:** `/learn#work`
- **Reached by:** Open What to work on as typists with 1 and 12 verses.
- **A person can:** See the verse with the most missed keys and start a clean drill on it.
- **Proof:** Names the verse in Acts 13 and offers a clean drill without naming any letter, word or pattern spot.
- **Capture:** `coach-early-1440.png`, `coach-early-390.png`

### coach-no-records (new browser)

- **Address:** `/learn#work`
- **Reached by:** Seed 530 Read rows with zero keystroke records and visit Learn, Score and Acts 13.
- **A person can:** Read the honest one-line notice where records are needed without any fabricated numbers.
- **Proof:** Zero occurrences of the word sample on any coach screen; What to work on shows one line and no made-up spot numbers.
- **Capture:** `coach-no-records-1440.png`, `coach-no-records-390.png`

### chapter-result (new browser)

- **Address:** `/read/acts/13`
- **Reached by:** Finish the last verse of Acts 13 (and 3 John 1) in Read.
- **A person can:** Read the chapter result above the verses, and the book card on the last chapter of a book.
- **Proof:** The window shows the result, above the verses: the sentence, speed and keys right each with the usual, a word and a shape, a bar for each of the 52 verses with the usual speed across them and the most misses numbered, the score and why, each costly word in its phrase, and both buttons. The speed is the mean of the verses under it and the only one for the chapter. 3 John 1, typed with more misses than usual, has the same, says more misses for their length in both sentences, and has the book's card with the same speed.
- **Capture:** `chapter-result-1440.png`, `chapter-result-390.png`

### chapter-result-again (new browser)

- **Address:** `/read/acts/13`
- **Reached by:** Reopen finished Acts 13 after a reload and after visiting Learn.
- **A person can:** See the same chapter result worked out from history.
- **Proof:** Result numbers are identical on first visit, after reload, and on second visit.
- **Capture:** `chapter-result-again-1440.png`, `chapter-result-again-390.png`

### drill-result (new browser, signed in)

- **Address:** `/learn/drill?kind=clean`
- **Reached by:** Signed out, drill a clean verse, leave a drill of a chapter's words partway, and finish one. Then sign in, out, in as a second account, and as the first again, and delete that account.
- **A person can:** See each word's speed and misses before and in the drill, find the result again, and keep it from everybody else.
- **Proof:** Each word has its numbers before and in the drill, with a word and a shape. The drill left partway says so and which word had passed. The result reads the same after a reload and for the account that signs in. It is gone after signing out and after the account is deleted, and a second account is not shown it while its rows are in the browser. The drills add no verse, no keystroke record and no lesson.
- **Capture:** `drill-result-1440.png`, `drill-result-390.png`

### read-mark (new browser)

- **Address:** `/read/acts/14`
- **Reached by:** Choose Type for accuracy on Learn, type a verse in Read, switch to Speed and reload.
- **A person can:** Keep the chosen mark in view with no timer, see met/not-met per verse, and remember the switch.
- **Proof:** Mark and switch stay in view with no timer, finished verse shows word and shape, and Speed choice survives reload.
- **Capture:** `read-mark-1440.png`, `read-mark-390.png`

### coach-speed (new browser)

- **Address:** `/learn`
- **Reached by:** Set GUTENTYPE_TYPING_BASELINE to a report that typing-pairs.ts made on this machine (docs/TYPING-SPEED.md). Seed 31,102 verses (the whole Bible) and 20 finished drills, and open Learn, Score, and Read.
- **A person can:** Open Learn and Score within 2 seconds and type in Read, with a chosen mark in view, as fast as in the release before.
- **Proof:** Learn and /learn/score each show their numbers within 2000 ms, Ways to improve opens with 20 drills listed within 2000 ms, and 200 keys in Read with the mark in view stay within 10% of the slowest baseline run at that width. The milliseconds of all three are printed.
- **Capture:** `coach-speed-1440.png`, `coach-speed-390.png`

### coach-look (new browser)

- **Address:** `/learn`
- **Reached by:** Visit every coach screen and row in Night and Kraft at 1440 and 390.
- **A person can:** Read every status with a word and shape, with no sideways scroll and plain copy.
- **Proof:** Zero horizontal overflow, zero bare symbols without text, and zero forbidden sample/scolding/sermon words.
- **Capture:** `coach-look-1440.png`, `coach-look-390.png`

### coach-reader (new browser)

- **Address:** `/learn`
- **Reached by:** Capture Learn, Score and Acts 13 for four seeded typists (1, 12, 87, and 530 with a passed drill).
- **A person can:** Hand an independent reader the captures and ground-truth JSON to check all 12 answers.
- **Proof:** Captures Learn (all rows), Score, and Acts 13 for 1, 12, 87 and 530 verses plus coach-reader-truth.json.
- **Capture:** `coach-reader-1440.png`, `coach-reader-390.png`

### coach-signed-out (new browser)

- **Address:** `/learn`
- **Reached by:** Signed out, visit Learn, Score, Acts 13, and a drill.
- **A person can:** Use every coach screen without the browser sending anything about typing.
- **Proof:** Zero telling requests or WebSockets captured, and zero Read rows written to gutentype-read-owned.
- **Capture:** `coach-signed-out-1440.png`, `coach-signed-out-390.png`

### coach-no-model (new browser)

- **Address:** `/learn`
- **Reached by:** Audit server config source and visit every coach screen while watching network requests.
- **A person can:** Run the coach and drills purely in the browser with no AI model.
- **Proof:** Zero AI model key settings in server source and zero requests to any external or model host.
- **Capture:** `coach-no-model-1440.png`, `coach-no-model-390.png`

### coach-parity (new browser)

- **Address:** `/learn`
- **Reached by:** Check a beginner on Learn, then a past-letters typist on /learn?lesson=1.
- **A person can:** Keep Keybr's beginner path intact while removing old Learn pages and preserving stored history.
- **Proof:** Beginner gets Keybr lessons; past-letters gets CoachPage with 2/3 summary grid columns, no old waiting strings, and intact Read/keystroke stores.
- **Capture:** `coach-parity-1440.png`, `coach-parity-390.png`

### engine-lesson-reason (new browser)

- **Address:** `/learn#work`
- **Reached by:** Open What to work on with a planted weak spot and with flat typing (ISC-154 replacement for removed 4-verse lesson).
- **A person can:** See each drill item’s reason, cost, was and now, and start its drill.
- **Proof:** Every listed weak spot states its cost and reason beside its drill button (at most 5 items); flat typing shows the nothing-worse line and still offers a drill.
- **Capture:** `engine-lesson-reason-1440.png`, `engine-lesson-reason-390.png`

### engine-learn-glance (new browser)

- **Address:** `/learn`
- **Reached by:** Seed 530 verses past the letters and open Learn (ISC-160 replacement for removed answer page).
- **A person can:** Answer am I getting better on the first screen without scrolling.
- **Proof:** The coach’s note, score with Why it moved link, next-chapter button, and four closed rows appear at the top at 1440 and 390; summary grid has 2 columns at 390 and 3 at 1440.
- **Capture:** `engine-learn-glance-1440.png`, `engine-learn-glance-390.png`

### profile-before-days (new browser, signed in)

- **Address:** `/profile`
- **Reached by:** Sign in on a second browser and open Profile while the server is slow to say which days the account has, and then does not.
- **A person can:** Read that the days are being read, then that the server did not answer, and press Try again.
- **Proof:** No day is marked and no number is shown before the server's answer, nor without one. After Try again the calendar and the three numbers are those of the first browser.
- **Capture:** `profile-before-days-1440.png`, `profile-before-days-390.png`

### read-start (new browser)

- **Address:** `/read`
- **Reached by:** Open Read in a browser that has never been here.
- **A person can:** Press Start, or open any book.
- **Proof:** The counter is 0 of 31,086, the button reads Start at John 1:1 and opens that verse, and every book is a link.
- **Capture:** `read-start-1440.png`, `read-start-390.png`

### read-continue

- **Address:** `/read, /read/john/5`
- **Reached by:** Press Continue on Read, type the verse it opens, reload, then type that verse again.
- **A person can:** Go on in the chapter typed last, and see each new verse counted.
- **Proof:** Continue opens John 5:3. Typing it takes the counter from 67 to 68 on the chapter and on Read; typing it again leaves 68. After a reload the next open verse is current.
- **Capture:** `read-continue-1440.png`, `read-continue-390.png`

### read-continue-other-translation

- **Address:** `/read`
- **Reached by:** Type in the Berean Standard Bible, switch to the King James Version, and press Continue on Read.
- **A person can:** Go on where the other translation left off.
- **Proof:** The counter keeps its 67 verses, now of 31,102, and Continue opens John 5:3, though John 5:1 is not typed in the King James Version. John's own page goes on at John 5:3 too, with chapter 1 finished and chapter 5 in progress.
- **Capture:** `read-continue-other-translation-1440.png`, `read-continue-other-translation-390.png`

### read-all-typed (new browser)

- **Address:** `/read`
- **Reached by:** Open Read with every verse of the Bible typed.
- **A person can:** See that the whole Bible is done, and open any book.
- **Proof:** The counter is 31,086 of 31,086 with 66 of 66 books; the top card says every book is finished and has no button; no book is left open.
- **Capture:** `read-all-typed-1440.png`, `read-all-typed-390.png`

### read-forty-days (new browser)

- **Address:** `/read, /read/genesis, /read/genesis/13, /read/james`
- **Reached by:** Open Read, a book, a chapter and a finished book forty days in.
- **A person can:** See the whole-Bible count, each testament's and each book's, and the finished book's card with the count on it.
- **Proof:** Every page says 1,872 of 31,086; the books' verses add up to it; the card and its link carry it. Captured in Night and Kraft, each in grayscale too.
- **Capture:** `read-forty-days-1440.png`, `read-forty-days-390.png`

### share-standing (new browser)

- **Address:** `/share?pack=bsb&book=james&wpm=52&acc=97&date=2026-12-27&typed=1872&total=31086`
- **Reached by:** Open the link someone copied from their card.
- **A person can:** See how much of the Bible they have typed, on the page and in the picture.
- **Proof:** The card says 1,872 of 31,086 verses; `/share.png` with the same fields is a PNG, another one than for a link made before the card had the count, which still answers.
- **Capture:** `share-standing-1440.png`, `share-standing-390.png`

### five-verses (new browser)

- **Address:** `/read/john/11`
- **Reached by:** With four verses typed today, type a fifth.
- **A person can:** See the day count at the fifth verse, and the streak with it.
- **Proof:** The bar goes from 4 of 5 verses to Goal met, the line announces it, and the front page says the same after it is loaded anew.
- **Capture:** `five-verses-1440.png`, `five-verses-390.png`

### year-join (new browser)

- **Address:** `/, /year`
- **Reached by:** From the front page open the plan of Bible in a Year, join it, reload, and leave it again.
- **A person can:** See what the program is and all its days before joining, join with one button, and leave.
- **Proof:** 365 days are listed. Joining makes today Day 1 with Genesis 1–2 and Matthew 1; a reload and the front page keep it; the button opens Genesis 1:1. Leaving takes the front page back to the offer.
- **Capture:** `year-join-1440.png`, `year-join-390.png`

### year-read (new browser)

- **Address:** `/read/genesis/2, /read/matthew/1`
- **Reached by:** On Day 1, type the last verse of Genesis 2, go on to Matthew 1 from there, and type its last verse.
- **A person can:** Be led from one part of the day to the next, and told when the day is done.
- **Proof:** After Genesis 2:25 the chapter's button goes to Matthew 1:1. After Matthew 1:25 the chapter, the plan and the front page say that Day 1 is done. The days behind, when there are some, are links.
- **Capture:** `year-read-1440.png`, `year-read-390.png`

### letters-again (new browser)

- **Address:** `/learn`
- **Reached by:** Past the letters, press Practice from the first letters at the end of Learn, reload, type a lesson, and press Back to the coach.
- **A person can:** Go through Keybr's lessons from the first six letters, and go back to the coach whenever you like.
- **Proof:** The lesson has only the first six letters though all 26 were unlocked; a reload keeps it; the typed lesson is added; the coach comes back; every earlier verse, lesson and keystroke is the same as before.
- **Capture:** `letters-again-1440.png`, `letters-again-390.png`

### phone-keyboard-note (new browser)

- **Address:** `/, /read, /read/john/3`
- **Reached by:** Open the front page, Read and a chapter on a phone with nothing typed, then with a verse typed.
- **A person can:** See that the site works best with a real keyboard, and type on the phone all the same.
- **Proof:** The line shows on a phone for someone with no verse, on all three pages. It is not there on a computer, nor once a verse is typed.
- **Capture:** `phone-keyboard-note-1440.png`, `phone-keyboard-note-390.png`

### read-middle (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Type John 1:1–12, select verse 50 and type through verse 51, signed out with requests blocked.
- **A person can:** Keep typing in the middle of the screen through line wraps and verse changes.
- **Proof:** Each key keeps the caret within one line of the visible middle, up to the top scroll limit. Only wraps may slide. The last verses reach the middle.
- **Capture:** `read-middle-1440.png`, `read-middle-390.png`

### read-middle-phone (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Type John 1:1–12, select verse 50 and type through verse 51, signed out with requests blocked.
- **A person can:** Keep typing in the middle of the screen through line wraps and verse changes.
- **Proof:** With 390 px left above a simulated keyboard and reduced motion, every key puts the caret between the bar and keyboard, centered immediately wherever possible.
- **Capture:** `read-middle-phone-1440.png`, `read-middle-phone-390.png`

### strip-read (new browser)

- **Address:** `/read`
- **Reached by:** Open Read forty days in.
- **A person can:** See all 66 books in one line under the counter: which are finished, which are started and how far, and which are still to come.
- **Proof:** The strip says 5 of 66 books finished, 4 in progress; the three marks are filled, hatched and empty; at 1440 the books and chapters stand on the number's line and end where the strip does; all 66 books are in sight on screens 390 to 280 pixels wide.
- **Capture:** `strip-read-1440.png`, `strip-read-390.png`

### strip-profile (new browser)

- **Address:** `/profile`
- **Reached by:** Open Profile forty days in.
- **A person can:** Read the verses typed first, in the band, and the same strip over each testament's own number.
- **Proof:** The band starts with 1,872 of 31,086 verses typed; under The whole Bible stand the strip and the two testaments with 674 and 1,198 printed large; all 66 books are in sight on screens 390 to 280 pixels wide.
- **Capture:** `strip-profile-1440.png`, `strip-profile-390.png`

### strip-card (new browser)

- **Address:** `/read/james, /share?pack=bsb&book=james&wpm=52&acc=97&date=2026-12-27&typed=1872&total=31086&books=200000090000000000110000000000090000000010900000090000000090000000`
- **Reached by:** Open a finished book forty days in, then the link its card gives, then a link made before the card had the strip.
- **A person can:** See the finished book marked among all 66, on the card, on the shared page and in the picture.
- **Proof:** Card, page and picture say "5 of 66 books · 1,872 of 31,086 verses" over the strip with James marked. An older link shows its card without the line and the strip.
- **Capture:** `strip-card-1440.png`, `strip-card-390.png`

### strip-waiting (new browser)

- **Address:** `/read`
- **Reached by:** Open Read signed out with scripts off: what the server sends.
- **A person can:** See the strip's place, and no mark that is not known yet.
- **Proof:** 66 dashed outlines, none filled, and nothing said about them.
- **Capture:** `strip-waiting-1440.png`, `strip-waiting-390.png`

### strip-long-name (new browser)

- **Address:** `/share?pack=bsb&book=2-thessalonians&wpm=52&acc=97&date=2026-12-27&typed=47&total=31086&books=000000000000000000000000000000000000000000000000000090000000000000`
- **Reached by:** Open the card of the book with the longest name.
- **A person can:** Read the whole name over the strip.
- **Proof:** 2 Thessalonians ends inside the card, above the line and the strip; the picture is kept beside this capture.
- **Capture:** `strip-long-name-1440.png`, `strip-long-name-390.png`

### next-verse-address (new browser)

- **Address:** `/read/john/1?verse=2`
- **Reached by:** Type John 1:1 and 1:3 in the King James Version, go back to the Berean Standard Bible, and open Continue's address by itself.
- **A person can:** Open Continue in a new tab, or keep its address, and be at the verse it names.
- **Proof:** The front page, Read and John's page all link to /read/john/1?verse=2. The address opens verse 2, and so does the chapter's own; typing it goes on at verse 4, past verse 3. Under /de the link stays there.
- **Capture:** `next-verse-address-1440.png`, `next-verse-address-390.png`

### next-verse-everywhere (new browser)

- **Address:** `/, /read, /read/{book}, /read/{book}/{chapter}, /learn`
- **Reached by:** Type John 1:1, then John 5:1, then the whole of Jude.
- **A person can:** Go on at the same verse from whichever page they are on.
- **Proof:** The front page, Read, John's page and the finished chapter of Jude all say Continue at John 5:2 and link to it; Learn offers the same verse. With John finished too and Genesis 13:1-10 typed last, the front page and Learn both go to Genesis 13:11.
- **Capture:** `next-verse-everywhere-1440.png`, `next-verse-everywhere-390.png`

### book-finished-across (new browser)

- **Address:** `/read/jude`
- **Reached by:** Type Jude 1:1 in the King James Version and the rest of Jude in the Berean Standard Bible, then open Jude.
- **A person can:** See that the book is finished, why it has no share card, and go on with the challenge.
- **Proof:** The page says Jude is finished, across translations, that the card is for a book typed in one, and offers Continue at John 1:1. The chapter keeps the count of the translation in use and says where it was typed; so do John's page and John 1, typed in the King James Version alone. Captured in Night and Kraft, each in grayscale too.
- **Capture:** `book-finished-across-1440.png`, `book-finished-across-390.png`

### progress-signed-out

- **Address:** `/, /read, /read/john, /profile`
- **Reached by:** Come back signed out, with 67 verses typed in this browser: with the app's scripts not here, then on a slow network, then with scripts off.
- **A person can:** Read that the verses are being counted, then their own number; never that nothing is typed.
- **Proof:** Without the app the front page, Read and the book page show dashed outlines and "All books", and no number, no Start and no mark. On a slow network every page ends at 67 and never says the size of the Bible as something to start, 0 of it, or Start at John 1:1.
- **Capture:** `progress-signed-out-1440.png`, `progress-signed-out-390.png`

### progress-slow (signed in)

- **Address:** `/, /read, /read/john, /profile`
- **Reached by:** Come back signed in, with 67 verses kept with the account and none in this browser, while the account takes its time.
- **A person can:** Read their own numbers, or that the verses are being counted; never zero.
- **Proof:** The front page, Read and the book page keep the server's 67 the whole time. Profile says "Counting verses" with no number. Once the account answers, every page says 67. No page ever said 0, the size of the Bible as something to start, or Start.
- **Capture:** `progress-slow-1440.png`, `progress-slow-390.png`

### progress-failed (signed in)

- **Address:** `/, /read, /read/john, /profile`
- **Reached by:** The same, while the account cannot be read.
- **A person can:** Read that the progress could not be loaded, and press Try again.
- **Proof:** Every page says that the progress could not be loaded. The front page, Read and the book page still show the server's 67; Profile shows no number. Try again brings 67 on each.
- **Capture:** `progress-failed-1440.png`, `progress-failed-390.png`

### chapter-failed (signed in)

- **Address:** `/read/john/1, /read/john/5`
- **Reached by:** Come back signed in, with John 1 and John 5:1-2 kept with the account and none in this browser, and open a chapter while the account cannot be read.
- **A person can:** Read that the progress could not be loaded, press Try again, or pick a verse and type it.
- **Proof:** John 1 opens no verse and does not say that it is done; John 5 opens no verse either. Both say that the progress could not be loaded. Try again says that John 1 is done, and opens John 5:3.
- **Capture:** `chapter-failed-1440.png`, `chapter-failed-390.png`

### kept-page (new browser, signed in)

- **Address:** `/read/3-john/1`
- **Reached by:** Sign in, open a chapter or Learn, and sign out. Type signed out, then have the browser show the page from its own copy, made while you were signed in.
- **A person can:** Read under the text that the page is out of date, and load it again.
- **Proof:** The days typed signed out stay as they are and are not taken for the account. The page shows them, says that it is out of date, and is a signed-out one when loaded again.
- **Capture:** `kept-page-1440.png`, `kept-page-390.png`

### goal-met-learn (new browser)

- **Address:** `/learn`
- **Reached by:** Signed out, with yesterday's goal met and a few seconds of today's 10 minutes left, type a lesson to its end.
- **A person can:** Read under the text that the goal is met and how long the streak is, and go straight on typing.
- **Proof:** The line at the foot of the typing screen turns into a band with a mark, the words and the new streak. It is as high as before, covers no text and leaves the keys in the typing: the next lesson takes them without a click. After a reload it does not announce the goal again.
- **Capture:** `goal-met-learn-1440.png`, `goal-met-learn-390.png`

### goal-met-read (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Signed out, with yesterday's goal met and a few seconds of today's 10 minutes left, type into a verse.
- **A person can:** Read under the verse that the goal is met and how long the streak is, and go straight on typing.
- **Proof:** As in Learn, in the middle of a verse: the letters go on from where they were.
- **Capture:** `goal-met-read-1440.png`, `goal-met-read-390.png`

### one-goal (new browser)

- **Address:** `/`
- **Reached by:** Signed out in a new browser, spend three minutes on a lesson and seven on verses.
- **A person can:** See the same goal, minutes and words on Learn, on a chapter and on the front page.
- **Proof:** The goal of 10 minutes is met by the two together, and all three pages say so in the same words.
- **Capture:** `one-goal-1440.png`, `one-goal-390.png`

### challenge-persists (new browser)

- **Address:** `/`
- **Reached by:** Signed out, type a verse. Then reload the page, and close the browser and open it again.
- **A person can:** Find the count of verses, the goal bar, the streak and the days as they were.
- **Proof:** All of them are the same after the reload and in the browser started again on the same profile.
- **Capture:** `challenge-persists-1440.png`, `challenge-persists-390.png`

### learn-history-parity (new browser)

- **Address:** `/profile`
- **Reached by:** With thirty lessons in this browser open Profile; then type in Read until Learn hands over, and open Profile again.
- **A person can:** Find every lesson, every unlocked letter and every chart as they were.
- **Proof:** The kept lessons are the same to the byte. Profile's Learn part reads and draws the same before and after Learn hands over to the coach: the charts, the letters, how many of the 26 are unlocked, and the lessons, the time, the speed and the accuracy, for all time and for today. `learn-history-parity-before` and `learn-history-parity-after` are the two pictures.
- **Capture:** `learn-history-parity-1440.png`, `learn-history-parity-390.png`

### score-rank-shown (new browser, signed in)

- **Address:** `/`
- **Reached by:** Sign in with six weeks of keyboard typing in Read, a listed name and the agreement, among 24 other ranked accounts.
- **A person can:** See the same score and the same place on the front page, in Read, on Learn and on Profile, and find that place on the leaderboard.
- **Proof:** The four pages say one score and one place, and the leaderboard's own row says that place and the best. Learn's first screen does not show the best, and its button does not move as the score and the rank arrive. Profile names the listing.
- **Capture:** `score-rank-shown-1440.png`, `score-rank-shown-390.png`

### engine-record-reload (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Type John 1:1 twice signed out, with corrections, then reload. Use a touch screen at 390 px.
- **A person can:** Keep both attempts and one verse of progress. Only keyboard typing counts for the score.
- **Proof:** Both records survive unchanged, the last replays to the saved row, and no keys or score request leaves the page.
- **Capture:** `engine-record-reload-1440.png`, `engine-record-reload-390.png`

### typing-latency-read (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Set GUTENTYPE_TYPING_BASELINE to a report made on this machine: the control from typing-speed.ts --save, or the pairs from typing-pairs.ts (docs/TYPING-SPEED.md). The default is typing-speed-before.json in the capture folder.
- **A person can:** Type across verse boundaries with 30 stored keyboard verses and an active score.
- **Proof:** After 20 warm-up keys the median and 95th percentile of 200 keys stay within 10% of the slowest baseline. The updated score matches all saved finishes.
- **Capture:** `typing-latency-read-1440.png`, `typing-latency-read-390.png`

### engine-replay (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Type the first verse in Read, correcting three wrong keys.
- **A person can:** Finish a verse and see its speed and accuracy.
- **Proof:** Replaying a compact record made from the test input timings gives exactly the speed and accuracy Read saved.
- **Capture:** `engine-replay-1440.png`, `engine-replay-390.png`

### engine-weak-spots (new browser)

- **Address:** `/read/john/1`
- **Reached by:** Type the first verse in Read and correct mistakes on Word.
- **A person can:** Finish the verse and keep typing.
- **Proof:** Read marks the verse as typed. On simulated repeat readings of that text the engine names nothing while the typing is steady, then only Word once it is slower than it was, closes it when it is back and remembers the closure after a slip.
- **Capture:** `engine-weak-spots-1440.png`, `engine-weak-spots-390.png`

### score-readout (new browser)

- **Address:** `/`
- **Reached by:** The check puts the shared readout in the band and on the page with made-up scores.
- **A person can:** Read the current score, the rank of the best score, a signed-out estimate and how to get a first score.
- **Proof:** All three sizes link only the rank to the leaderboard. The estimate links to sign-in. The words and numbers fit at both widths, in Night, Kraft and grayscale.
- **Capture:** `score-readout-1440.png`, `score-readout-390.png`
