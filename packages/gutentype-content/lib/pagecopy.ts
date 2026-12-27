/*
 * Text for the pages both the server (first paint, crawlers, curl checks) and the browser render, kept in one
 * place so they never disagree. Plain product copy; no devotional language (ISC-46).
 */
import { Pack } from "./pack.ts";

export type CopySection = {
  readonly heading: string;
  readonly paragraphs: readonly string[];
};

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
        "Nothing about you is stored on our server, apart from the error log described below. Your lesson results, your settings, the verses you have typed and your day records (how many minutes you typed each day, and your goal) stay in this browser (local storage and IndexedDB) until you clear them.",
        "A cookie named prefs remembers your color theme. It holds no identifier.",
        "When you finish a book, and when you pass your tenth Learn lesson, the browser sends one anonymous count to our server.",
        "After each Learn lesson, signed in or not, the browser also sends one anonymous count of that lesson's speed and accuracy, rounded down to the nearest 5 words per minute and the nearest whole percent (for example, 40 wpm and 96%). The Profile page compares your speed and accuracy with these counts from the last 90 days.",
        "Each of these requests carries only the counter's name: no cookie, no id, not the text you typed, nothing else. We keep a daily total per counter and do not record the address it came from. The daily totals are kept with no end date; with no id and no address in them, they cannot be traced back to you. These counts and Cloudflare's page counts, described below, are the only things that leave a signed-out browser.",
      ],
    },
    {
      heading: "If you sign in",
      paragraphs: [
        "Signing in stores your email, which books and chapters you typed, and on which days and for how many minutes you typed, so they follow you to other devices.",
        "On our server we keep: your account (email, a display name, the date you joined, and whether you chose to stay anonymous); if you use Google, the Google account id, name, profile link and picture link Google sends us; pending sign-in links (deleted after 15 minutes or on use); your settings and lesson statistics; your best lesson results in a high-score list (kept for the high-score table, which is switched off); your reading progress per verse (speed and accuracy); a day record for each day you typed; and a session file that keeps you signed in for 14 days.",
        "A day record holds four things: the date, the minutes you typed that day, your daily goal in minutes, and whether you met it. We keep it until you delete your account. While you are signed in, this browser holds a copy too; signing out removes that copy.",
        "To stop abuse of sign-in emails we keep a salted hash of the email address and of the network address for one hour after each sign-in request. A table left from Keybr's paid tier (orders) exists but is always empty: there is nothing to buy.",
        "Sign-in emails are sent by our email provider, which sees your address to deliver the message.",
      ],
    },
    {
      heading: "Server logs",
      paragraphs: [
        "When the server hits an error, its log records that request, including your network address. If a sign-in email fails to send, the log records the address it was for. We read the log only to fix faults. It is capped in size, and its oldest lines are deleted as new ones arrive.",
      ],
    },
    {
      heading: "Children",
      paragraphs: [
        "Accounts are for people 13 and older. The sign-in form asks for your birth year first; if you are under 13 you can keep typing without an account, and nothing is stored on our server.",
      ],
    },
    {
      heading: "Deleting your account",
      paragraphs: [
        "On your account page you can delete your account. That removes your account, your sign-in links, your settings, your lesson statistics, your reading progress and your day records from our server.",
      ],
    },
    {
      heading: "Ads and analytics",
      paragraphs: [
        "There are no ads on this site. Cloudflare, which serves it, counts visits for us with a small script called Cloudflare Web Analytics. It tells us which pages are opened and how fast they load, what site you came from, your country, and your kind of browser, device and operating system. Cloudflare says it uses no cookies and does not identify you.",
        "That script does not run on the page a sign-in link opens. Everything else on a page loads only from this site.",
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
