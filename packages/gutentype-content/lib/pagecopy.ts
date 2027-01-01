/*
 * Text for the pages both the server (first paint, crawlers, curl checks) and the browser render, kept in one
 * place so they never disagree. Plain product copy; no devotional language (ISC-46).
 */
import { Pack } from "./pack.ts";

export type CopySection = {
  readonly heading: string;
  readonly paragraphs: readonly string[];
};

export const leaderboardCopy = {
  title: "Leaderboard",
  heading: "Best scores ever",
  intro: "Only people who choose a leaderboard name appear here.",
} as const;

/** `/privacy` (ISC-41, ISC-64, ISC-57, ISC-65): what is stored, where, and for how long. */
export const privacyCopy: {
  readonly title: string;
  readonly sections: readonly CopySection[];
} = {
  title: "Privacy",
  sections: [
    {
      heading: "If you never sign in",
      paragraphs: [
        "As long as nobody signs in or asks for a sign-in email in this browser, nothing about you is stored on our server apart from the error log described below. Your lesson results, your settings, the verses you have typed and your day records (how many minutes you typed each day, and your goal) stay in this browser (local storage and IndexedDB) until you clear them.",
        "For each verse you finish in Read, this browser also keeps every key you pressed, with its timing and whether it was right (in IndexedDB; after several mistakes on one character, only the first wrong key). The record stays until you clear this site's data, and your score is worked out from it. Typing on a phone's touch keyboard is recorded too and does not count toward the score, and neither does a verse typed faster than a person can type. While you are signed out, your Read keystrokes and score stay in this browser. Once at least 20 people are ranked, the site publishes a count for each best score. Your browser uses those counts to estimate your rank without sending your score.",
        "When a verse is measured, a pause of more than five seconds before a key counts as five seconds, so a stop in the middle of a verse does not make you look slow. The timing of each key is stored as you typed it.",
        "This browser also keeps the result of each drill you do in Learn (the words or the verse, how you typed them in Read before and in the drill, whether they passed, and the date), the mark you choose for the next chapter (accuracy or speed), and your goal for the week. The drills are in IndexedDB, the other two in local storage. None of the three is ever sent to our server. They stay until you clear this site's data; the drills done without an account go to the first account that signs in here, and stay in this browser.",
        "When someone does sign in here, the verses and the day records typed in this browser without an account become part of that person's account, whoever typed them. They are sent to our server as described below, and the day records are deleted from this browser when that person signs out with the Sign out button.",
        "Verses typed here while someone is signed in are kept under that account's id and go to no other account. When that person signs out with the Sign out button, the ones their account has are deleted from this browser. Any not sent yet stay, shown to nobody else, until that person signs in here again; if the session only runs out, all of them stay that way. Before this browser kept verses by account, it did not note whose they were: those count as typed without an account, and an older copy of them stays, no longer used, until you clear this site's data. So every verse in this browser belongs to one account, or to the browser while nobody is signed in.",
        "A cookie named prefs remembers your color theme. It holds no identifier.",
        "When you finish a book, and when you pass your tenth Learn lesson, the browser sends one anonymous count to our server.",
        "After each Learn lesson, signed in or not, the browser also sends one anonymous count of that lesson's speed and accuracy, rounded down to the nearest 5 words per minute and the nearest whole percent (for example, 40 wpm and 96%). The Profile page compares your speed and accuracy with these counts from the last 90 days.",
        "Each of these requests carries only the counter's name: no cookie, no id, not the text you typed, nothing else. We keep a daily total per counter and do not record the address it came from. The daily totals are kept with no end date; with no id and no address in them, they cannot be traced back to you. Cloudflare also counts page visits as described below.",
        "If you ask for a sign-in email, the next section explains what we keep even if you never use the link.",
      ],
    },
    {
      heading: "If you sign in",
      paragraphs: [
        "Signing in stores your email, which books and chapters you typed, on which days and for how many minutes you typed, and every key you press in Read, with its timing and whether it was right, so they follow you to other devices. Key timing like this can identify a person.",
        "If you agreed to an earlier version that did not mention keystrokes, we ask again. Until you agree, your Read keystrokes stay in this browser and your score stays out of the ranking. Once you agree, the record goes to your account, including verses typed here while signed out. If you share a browser, that can include someone else's typing.",
        "Verses typed signed out are held in this browser for the first account that signs in after them, marked with that account's id. They count toward the score that person sees here, and their keystrokes are not sent until that person agrees. If that person signs out without agreeing, the keystrokes stay in this browser for that account, and no other account gets them.",
        "Every time you finish a verse in Read, even one you have typed before, we save the translation, book, chapter and verse with your account. We keep when you finished, whether you used a touch keyboard, and your speed and accuracy. For each character we save the expected key, the time since the previous key and whether you got it right. If you make several mistakes on one character, we keep only the first wrong key.",
        "Your account holds your current score, your best score, how many verses you typed on a keyboard, when we updated your score and whether we removed you from the ranking. We calculate your score from your speed and accuracy in Read. Verses typed on a touch screen are recorded and do not count, and lessons do not count either. The keystrokes of a verse typed faster than a person can type do not count and are not kept with your account. Neither is a verse typed at the same time as another verse your account has, or one whose wording is not the wording we have for it. An account keeps at most 150,000 verses. A verse finished more than ten minutes ahead of our server's clock is not taken until that time has come. Your account page says how many verses in that browser are waiting or were not kept, except those typed too fast.",
        "Your best score determines your rank. If you choose a leaderboard name, that name, your best score and your place are public. The leaderboard shows nothing else about you. We keep the name you type and a lowercase copy to check that it is unique. We never choose a leaderboard name from your email or Google profile. Without a name you can rank without appearing on the leaderboard.",
        "On our server we keep: your account (email, a display name, the date you joined, and whether you chose to stay anonymous); if you use Google, the Google account id, name, profile link and picture link Google sends us; pending sign-in links; your settings and lesson statistics; your best lesson results in a high-score list (kept for the high-score table, which is switched off); your reading progress per verse (speed and accuracy); a day record for each day you typed; and a session file that keeps you signed in for 14 days.",
        "A day record holds four things: the date, the minutes you typed that day, your daily goal in minutes, and whether you met it. We keep it until you delete your account. No day record is sent before you have agreed to the sentence that names days and minutes, and one typed with the daily goal switched off is never sent.",
        "A browser you sign in with holds a copy of your day records too, under your account's id. When you press Sign out, it first sends what your account does not have yet. If that does not work, the page says so, and you choose whether to stay signed in or to sign out anyway. Signing out with the button deletes the copy from that browser, and so does deleting your account there. If the browser does not let us delete it, the page says so and how to remove it yourself. If the browser lets us keep a note of it, we try again when the site is next opened there, before any day is shown. If you open the sign-out address yourself, without the button, nothing is sent and nothing is deleted. The copy stays in that browser, as it does when a session runs out.",
        "If your session only runs out, the copy stays in that browser. A page that is still open can go on showing it and adding to it, and so can a page the browser brings back from its own memory, with the Back button or in a tab it opens again. A page our server sends after that does not show it. When you sign in there again it is back, with the minutes typed there in the meantime without an account added to it. When someone else signs in there instead, your copy is deleted, together with anything in it that had not been sent, and the minutes typed in the meantime go to that person's account.",
        "A browser you sign in with holds a copy of your Read keystrokes as well, under your account's id. When you press Sign out, it first sends what your account does not have yet, if you have agreed to that. If that browser still has verses your account does not, typed in any of its tabs, the page says how many before it removes anything, and signing out anyway removes them for good. It does not count verses typed faster than a person can type; those are removed without a word. Signing out with the button deletes the copy from that browser, and so does deleting your account there; the page gives the number then too, before you confirm. If the browser does not let us delete it, the page says so, and we try again when the site is next opened there, unless there are more such verses by then than the page told you. If you open the sign-out address yourself, or your session runs out, the copy stays in that browser, also when someone else signs in there. Pages opened after that do not show it until you sign in there again.",
        "Your drill results, the mark you chose and your goal for the week are kept under your account's id in the browser you used, and nowhere else: they are not sent to your account and do not follow you to another device. Only the minutes you spend in a drill go to your account, as part of the day's minutes. Signing out with the button deletes all three from that browser, and so does deleting your account there. If your session only runs out, they stay in that browser and are shown to nobody else.",
        "In local storage your browser notes, under your account's id, how far it has read your keystrokes from your account and whether it still has a copy to delete.",
        "Your browser remembers, under your account's id, that you agreed to the sentence. Between the sign-in form and your first visit signed in it keeps the time you agreed and how you chose to sign in: for an emailed link, a short code made from your email address, not the address itself; for Google, the word google; that counts for 15 minutes.",
        "If you are signed in, opening a valid sign-in link leaves your session unchanged and starts no new one.",
        "Each time you open a valid sign-in link while signed out, your browser gets a fresh session cookie. The first five times anyone does this with the same link, the server saves an empty session file. From the sixth time on, it saves a file only when you press the button and sign in.",
        "A session stops working after 14 days without a visit. Its file is deleted when you sign out, when you delete your account, or, once those 14 days are over, by a daily clean-up, which also runs at the first visit after the server starts.",
        "Before we try to send a sign-in email, we store your email address, the link code and the time we created the link. The link stops working after 15 minutes. We delete the record when you use the link. A new link for the same address replaces the old one.",
        "Once an unused link is more than 15 minutes old, we delete its record the next time anyone asks for a sign-in email, even if we refuse that request.",
        "We allow 3 sign-in email requests per address and 20 per network in any hour. When email sign-in is on, we keep the time of each valid request and a salted SHA-256 hash of your network for at least one hour. We use your IPv4 address or the first 56 bits of your IPv6 address.",
        "If the request passes every limit, we try to send the email and add a separate salted SHA-256 hash of your email address (trimmed and lowercased) to the hourly record. If any limit blocks the request, we leave the email hash empty. The request still counts toward your network's hourly and daily limits.",
        "Once the record is more than an hour old, we delete it the next time anyone asks for a sign-in email, even if we refuse that request.",
        "The daily limits are 10 requests per network and 5 per email address. A request that passes the hourly and network checks counts toward your address's daily limit, even if the site has already made 90 send attempts.",
        "Daily email and network counts use hashes that change at midnight UTC. We count up to five empty session files per link under a hash of the link code, dated to the day we issued it. All three counts use the first 27 hexadecimal digits of a salted SHA-256 hash.",
        "We delete each day's hashed counts on the first request for a sign-in email at or after 01:00 UTC the next day, even if we refuse the request.",
        "Deleting your account immediately clears the hourly records and daily counts tied to your email address. The usual cleanup schedule applies to records with an empty email hash and to daily network and link counts.",
        "We keep one daily total for the whole site, with no identifiers and no expiry date. It counts up to 90 attempts to send sign-in emails per UTC day, including failed attempts.",
        "A table left from Keybr's paid tier (orders) exists but is always empty: there is nothing to buy.",
        "Sign-in emails are carried by Cloudflare. We give it your email address and the sign-in link. Cloudflare keeps a delivery log that holds your address. The mail key lives only in the server's env file, never in the site's public source code.",
        "If you sign in with Google, your Google profile picture is shown on the site, and it loads from Google.",
      ],
    },
    {
      heading: "Server logs",
      paragraphs: [
        "When the server hits an error, its log records that request, including your network address. If a sign-in email fails to send, the log records that it failed, but not the email address it was for. We read the log only to fix faults. It is capped in size, and its oldest lines are deleted as new ones arrive.",
      ],
    },
    {
      heading: "Children",
      paragraphs: [
        "Accounts are for people 13 and older. The sign-in form asks for your birth year first. If you are under 13, you can keep typing without an account. As long as nobody signs in or asks for a sign-in email in that browser, nothing about you is stored on our server apart from the error log described above.",
        "If someone else, a parent for example, signs in to their account in the same browser, the verses, days and minutes typed there without an account go to that account and are stored on our server with it. To keep them apart, use a separate browser profile for each person.",
      ],
    },
    {
      heading: "Deleting your account",
      paragraphs: [
        "We keep your Read keystrokes and scores on our server until you delete your account. Deleting it erases those keystrokes, your current and best scores, your rank, any mark excluding you from the ranking and your leaderboard name.",
        "If we remove a name from the leaderboard, we keep a separate record of the removed name and the time of removal without your account number. That record stays after account deletion.",
        "On your account page you can delete your account. That removes your account, your sign-in links, your settings, your lesson statistics, your reading progress and your day records from our server. The copies of your day records, your verses and your Read keystrokes in the browser you do it in are deleted too, apart from the older copy of verses described above. So are the drill results, the chosen mark and the goal for the week kept there for you. A copy in another browser you had signed in with is not shown on pages opened after that. It stays there until you clear this site's data in that browser; the day records also go when someone signs in there. Verses typed signed out that you never agreed to send stay in their browser until you clear its data too.",
      ],
    },
    {
      heading: "Ads and analytics",
      paragraphs: [
        "There are no ads on this site. Cloudflare, which serves it, counts visits for us with a small script called Cloudflare Web Analytics. It tells us which pages are opened and how fast they load, what site you came from, your country, and your kind of browser, device and operating system. Cloudflare says it uses no cookies and does not identify you.",
        "That script does not run on the page a sign-in link opens. Everything else on a page loads only from this site, apart from the picture of someone signed in with Google.",
      ],
    },
  ],
};

/**
 * `/help`: how Learn and Read work. Replaces Keybr's help, which explains made-up practice words (Gutentype's are
 * all real words) and keybr.com's features. Plain product copy (ISC-46).
 */
export const helpCopy: {
  readonly title: string;
  readonly sections: readonly CopySection[];
} = {
  title: "Help",
  sections: [
    {
      heading: "Learn",
      paragraphs: [
        "Learn teaches touch typing with Keybr's adaptive lessons. You start with six letters. When every letter in play reaches your target speed, the next letter unlocks, and the lesson focuses on the letter you are slowest at.",
        "Every word in a lesson is a real word from the translation you picked, and each lesson includes a short run of words taken straight from a verse.",
        "Once you know every letter, Learn becomes a coach that works from your typing in Read. To go through the letters again, press Practice from the first letters at the bottom of Learn. Nothing you have typed is lost.",
      ],
    },
    {
      heading: "Read",
      paragraphs: [
        "Read is for typing the Bible itself, verse by verse. Pick a book and a chapter, then click the verse or press Enter and start typing. There is no timer.",
        "Each verse records its speed and accuracy when you finish it, and the page remembers where you stopped. Finish a book to get a card you can download or share.",
      ],
    },
    {
      heading: "Your streak",
      paragraphs: [
        "A day counts when you type 5 verses in Read, or type for 10 minutes (or the number of minutes you set yourself). Days in a row make your streak.",
      ],
    },
    {
      heading: "Bible in a Year",
      paragraphs: [
        "An optional program: the whole Bible in 365 days, with some of the Old Testament and some of the New each day. The day you join is Day 1. Your streak does not depend on it.",
      ],
    },
    {
      heading: "Quotes and dashes",
      paragraphs: [
        "Verses keep the punctuation of their source. Type a plain ' or \" for curly quotes and a plain - for any dash.",
      ],
    },
    {
      heading: "Speed and accuracy",
      paragraphs: [
        "Speed is words per minute, counting five characters as one word. Accuracy is the share of keys you typed right the first time.",
      ],
    },
    {
      heading: "Your progress",
      paragraphs: [
        "Without an account, your progress stays in this browser. Signing in carries it to your other devices. The Privacy page says exactly what is stored.",
      ],
    },
  ],
};

/** `/translations` (ISC-28): every installed pack with its license and source. */
export const translationsCopy = () => ({
  title: "Translations",
  intro: "Pick the translation you type. Learn and Read both use it.",
  packs: Pack.ALL.size
    ? [...Pack.ALL].map((pack) => ({
        id: pack.id,
        label: pack.info.label,
        short: pack.info.short,
        license: pack.info.license,
        sourceUrl: pack.info.sourceUrl,
      }))
    : [],
});

/**
 * `/donate` (ISC-31, ISC-54, ISC-60, ISC-62). Until the receiving entity, the deductibility line and the processor
 * are confirmed in the ISA's Decisions, the page says only what is true now, and never mentions a surplus.
 */
export const donateCopy = {
  title: "Donate",
  paragraphs: [
    "Gutentype is free, with no ads and nothing to buy. Donations will pay for the server.",
    "Donations are not open yet.",
  ],
} as const;
