import { readFile } from "node:fs/promises";
import { type Context, type Middleware } from "@fastr/core";
import { NotFoundError } from "@fastr/errors";
import { type RouteOptions, type RouterState } from "@fastr/middleware-router";
import {
  countBible,
  findNextVerse,
} from "@gutentype/challenge/lib/bible-count.ts";
import { BookStrip } from "@gutentype/challenge/lib/BookStrip.tsx";
import { challengeCopy, formatCount } from "@gutentype/challenge/lib/copy.ts";
import {
  servedAttribute,
  writeServed,
} from "@gutentype/challenge/lib/served.ts";
import { stripFrom, titleLetters } from "@gutentype/challenge/lib/strip.ts";
import { yearCopy } from "@gutentype/challenge/lib/year/year-copy.ts";
import {
  activePackFromJson,
  type BookInfo,
  challengeLine,
  donateCopy,
  GutentypePaths,
  gutentypeProps,
  helpCopy,
  leaderboardCopy,
  learnLine,
  loadBook,
  offerCopy,
  offeredBook,
  Pack,
  privacyCopy,
  readBookPath,
  readChapterPath,
  sharePictureVersion,
  siteName,
  tagline,
  translationLabel,
  translationsCopy,
} from "@gutentype/content";
import { DataDir } from "@keybr/config";
import { type User } from "@keybr/database";
import {
  allLocales,
  defaultLocale,
  loadIntl,
  type LocaleId,
  PreferredLocaleContext,
  selectLocale,
} from "@keybr/intl";
import { Shell, View } from "@keybr/pages-server";
import {
  type AnyUser,
  type Meta,
  type PageData,
  PageDataContext,
  type PageInfo,
} from "@keybr/pages-shared";
import { staticTheme, ThemeContext, ThemePrefs } from "@keybr/themes";
import { type ReactNode } from "react";
import {
  createIntl,
  createIntlCache,
  type IntlShape,
  RawIntlProvider,
} from "react-intl";
import { FrontBand, FrontShelf, LearnLink, YearOffer } from "./front.tsx";
import { loadReadProgress, type VerseRow } from "./read.ts";
import { markOf, ReadIndexBody, symOf } from "./read-index.tsx";
import {
  parseShareCard,
  type ShareCard,
  shareCardReadouts,
  shareLines,
  sharePng,
} from "./share.ts";

/*
 * Server-rendered Gutentype pages (CONTRACTS § 3): Keybr's Shell with a real `body` built from pack metadata and the
 * shared page copy, so curl checks, crawlers and the first paint see the content before the browser app mounts.
 * Copied from Keybr's `renderPage`/`pageData` (server/lib/app/page/controller.tsx) rather than imported.
 */

type AuthState = { readonly user: User | null; readonly publicUser: AnyUser };
type Ctx = Context<RouterState & AuthState>;

/** Keybr's own locale pattern, built the same way, so `/{locale}` here and in Keybr is one route node. */
export const localePattern = `(${allLocales.filter((locale) => locale !== defaultLocale).join("|")})`;

const intlCache = createIntlCache();

/** Keybr's intl for the locale, plus this page's title, so formatting it never reports a missing message. */
async function pageIntl(
  locale: LocaleId,
  id: string,
  title: string,
): Promise<IntlShape> {
  const base = await loadIntl(locale);
  return createIntl(
    {
      locale: base.locale,
      defaultLocale: base.defaultLocale,
      defaultRichTextElements: base.defaultRichTextElements,
      messages: { ...(base.messages as Record<string, string>), [id]: title },
      onError: base.onError,
      onWarn: base.onWarn,
    },
    intlCache,
  );
}

function preferredLocale(ctx: Ctx): LocaleId {
  return selectLocale((...locales) =>
    ctx.request.negotiateLanguage(...locales),
  );
}

/** `/de` on a page under a language, otherwise nothing: what a link of the page starts with to stay in it. */
function localeBase(ctx: Ctx): string {
  const { locale } = ctx.state.params;
  return locale == null ? "" : `/${locale}`;
}

function themePrefs(ctx: Ctx): ThemePrefs {
  let cookie = ctx.cookies.get(ThemePrefs.cookieKey) || null;
  if (cookie) {
    try {
      cookie = decodeURIComponent(cookie);
    } catch {
      cookie = null;
    }
  }
  return ThemePrefs.deserialize(cookie);
}

/** The signed-in person's settings, read from Keybr's settings file (null when signed out or never saved). */
async function userSettings(ctx: Ctx): Promise<unknown> {
  const { user } = ctx.state;
  if (user == null) return null;
  try {
    return JSON.parse(
      await readFile(
        ctx.container.get(DataDir).userSettingsFile(user.id!),
        "utf8",
      ),
    );
  } catch {
    return null;
  }
}

type Rendered = {
  readonly title: string;
  /** What the dark band holds, when it is not the translation and the page's name. */
  readonly band?: ReactNode;
  readonly body: ReactNode;
  readonly meta?: readonly Meta[];
  readonly noindex?: boolean;
  /** A signed-in person's rows from every translation: the app shows their count until it has read them itself. */
  readonly rows?: readonly VerseRow[] | null;
};

type Page = {
  readonly path: string;
  readonly render: (ctx: Ctx, pack: Pack) => Promise<Rendered> | Rendered;
};

async function renderPage(
  ctx: Ctx,
  page: Page,
  locale: LocaleId,
): Promise<void> {
  const view = ctx.container.get(View);
  const canonicalUrl = ctx.container.get<string>("canonicalUrl");
  const settings = await userSettings(ctx);
  const pack = activePackFromJson(settings);
  const rendered = await page.render(ctx, pack);
  const title = `${rendered.title} · ${siteName}`;
  const titleId = `gutentype.title.${page.path}`;
  const intl = await pageIntl(locale, titleId, title);
  const url = String(new URL(ctx.request.path, canonicalUrl));
  const info: PageInfo = {
    path: page.path,
    title: { id: titleId, defaultMessage: title },
    link: { label: { id: titleId, defaultMessage: title } },
    meta: [
      ...(rendered.noindex ? [{ name: "robots", content: "noindex" }] : []),
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: siteName },
      { property: "og:title", content: title },
      { property: "og:description", content: tagline },
      { name: "twitter:card", content: "summary" },
      ...(rendered.meta ?? []),
    ].filter(
      (m, i, all) =>
        // A page's own meta replaces the default of the same name.
        all.findLastIndex(
          (n) =>
            (n.property ?? n.name) ===
            ((m as Meta).property ?? (m as Meta).name),
        ) === i,
    ),
  };
  const { user, publicUser } = ctx.state;
  const pageData: PageData = {
    base: canonicalUrl,
    locale,
    user: user?.toDetails() ?? null,
    publicUser,
    settings: (settings as PageData["settings"]) ?? null,
  };
  ctx.response.type = "text/html";
  ctx.response.headers.append("Link", view.preloadHeaders);
  if (ctx.state.user != null) {
    ctx.response.headers.set("Cache-Control", "private, no-cache");
  }
  ctx.response.body = view.renderPage(
    <RawIntlProvider value={intl}>
      <PreferredLocaleContext.Provider value={preferredLocale(ctx)}>
        <PageDataContext.Provider value={pageData}>
          <ThemeContext.Provider value={staticTheme(themePrefs(ctx))}>
            <Shell
              page={info}
              headers={ctx.request.headers}
              body={
                <main data-gt="page" {...servedProgress(rendered.rows, pack)}>
                  <div className="gt-band gt-screen">
                    {rendered.band ?? (
                      <div className="gt-wrap">
                        <div>
                          <p className="gt-kicker" data-gt="label">
                            {translationLabel(pack)}
                          </p>
                          <p className="gt-band__title">{rendered.title}</p>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="gt-wrap gt-main gt-firstpaint gt-stack">
                    {rendered.body}
                  </div>
                </main>
              }
            />
          </ThemeContext.Provider>
        </PageDataContext.Provider>
      </PreferredLocaleContext.Provider>
    </RawIntlProvider>,
  );
}

// Progress, for the signed-in person's own counts on `/read` and the book page.

async function loadProgressRows(
  ctx: Ctx,
  pack: Pack,
): Promise<readonly VerseRow[]> {
  const { user } = ctx.state;
  if (user == null) return [];
  return await loadReadProgress(user.id!, pack);
}

function servedProgress(rows: readonly VerseRow[] | null = null, pack: Pack) {
  return (
    rows && {
      [servedAttribute]: writeServed(
        countBible(rows, pack),
        findNextVerse(rows, pack),
      ),
    }
  );
}

/** The signed-in person's rows from every translation, as the whole-Bible counter takes them; null when signed out. */
async function loadAllRows(ctx: Ctx): Promise<readonly VerseRow[] | null> {
  if (ctx.state.user == null) return null;
  const packs = [...Pack.ALL].map((pack) => loadProgressRows(ctx, pack));
  return (await Promise.all(packs)).flat();
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** The account's settings hold a start of Bible in a Year. */
const joinedYear = (settings: unknown): boolean =>
  Boolean(
    (settings as Record<string, unknown> | null)?.[gutentypeProps.year.key],
  );

// The pages.

/**
 * The front page (ISC-98). Signed out, the server knows nothing of what a person typed: it says how much there is to
 * type and links to every book, and the browser puts the person's own count and Continue in its place.
 */
const home: Page = {
  path: "/",
  render: async (ctx, pack) => {
    const rows = await loadAllRows(ctx);
    const count = countBible(rows ?? [], pack);
    const known = rows != null;
    const joined = known ? joinedYear(await userSettings(ctx)) : null;
    const description = challengeLine(pack, formatCount(count.total));
    return {
      title: challengeCopy.title,
      rows,
      meta: [
        { name: "description", content: description },
        { property: "og:description", content: description },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      band: (
        <FrontBand
          count={count}
          next={findNextVerse(rows ?? [], pack)}
          known={known}
        />
      ),
      body: (
        <>
          <YearOffer href={localeBase(ctx) + year.path} joined={joined} />
          <FrontShelf count={count} known={known} />
          <LearnLink
            isNew={known && count.typed === 0}
            href={localeBase(ctx) + learn.path}
          />
        </>
      ),
    };
  },
};

const learn: Page = {
  path: "/learn",
  render: (_, pack) => ({
    title: "Learn",
    body: (
      <>
        <h1>Learn</h1>
        <p className="gt-lead" data-gt="intro">
          {learnLine(pack)}
        </p>
      </>
    ),
  }),
};

/**
 * The score's rule in one sentence, true of any person: how many verses they have, and what their own score did, is
 * drawn in their browser.
 */
const learnScore: Page = {
  path: GutentypePaths.learnScore,
  render: () => ({
    title: "Why your score moved",
    noindex: true,
    body: (
      <>
        <h1>Why your score moved</h1>
        <p className="gt-lead">
          Your score is the average speed of your latest 100 verses typed on a
          keyboard, cut down for missed keys; once you have 100, each new one
          pushes out the oldest one.
        </p>
      </>
    ),
  }),
};

/** A drill is made in the browser, from the person's own typing. */
const learnDrill: Page = {
  path: GutentypePaths.learnDrill,
  render: () => ({
    title: "Drill",
    noindex: true,
    body: (
      <>
        <h1>Drill</h1>
        <p className="gt-lead">A drill does not change your score.</p>
      </>
    ),
  }),
};

const leaderboard: Page = {
  path: GutentypePaths.leaderboard,
  render: () => ({
    title: leaderboardCopy.title,
    body: (
      <>
        <h1 className="gt-h2">{leaderboardCopy.heading}</h1>
        <p className="gt-lead">{leaderboardCopy.intro}</p>
      </>
    ),
  }),
};

/** Who has joined, and how far they are, is drawn in the browser. */
const year: Page = {
  path: GutentypePaths.year,
  render: () => ({
    title: yearCopy.title,
    meta: [
      { name: "description", content: yearCopy.offer },
      { property: "og:description", content: yearCopy.offer },
    ],
    body: (
      <>
        <h1 className="gt-h2">{yearCopy.title}</h1>
        <p className="gt-lead">{yearCopy.offer}</p>
        <p className="gt-lead">{yearCopy.optional}</p>
      </>
    ),
  }),
};

const readIndex: Page = {
  path: "/read",
  render: async (ctx, pack) => {
    const rows = await loadAllRows(ctx);
    return {
      title: "Read",
      rows,
      body: <ReadIndexBody rows={rows} pack={pack} />,
    };
  },
};

function bookParam(ctx: Ctx, pack: Pack) {
  const book = pack.book(String(ctx.state.params?.book ?? ""));
  if (book == null) throw new NotFoundError();
  return book;
}

function chapterParam(ctx: Ctx, chapters: number) {
  const value = String(ctx.state.params?.chapter ?? "");
  const chapter = /^\d{1,3}$/.test(value) ? Number(value) : 0;
  if (chapter < 1 || chapter > chapters) throw new NotFoundError();
  return chapter;
}

const readBook: Page = {
  path: "/read/{book}",
  render: async (ctx, pack) => {
    const book = bookParam(ctx, pack);
    const rows = await loadAllRows(ctx);
    const count = countBible(rows ?? [], pack);
    const { chapters } = count.books.find((b) => b.book.id === book.id)!;
    return {
      title: book.name,
      rows,
      body: (
        <>
          <h1>{book.name}</h1>
          <nav className="gt-crumbs" aria-label="Breadcrumb">
            <a href={localeBase(ctx) + GutentypePaths.read}>
              <span className="gt-sym" data-sym="left" aria-hidden="true" />
              All books
            </a>
          </nav>
          <div className="gt-head">
            <h2 className="gt-h2">Chapters</h2>
            <span className="gt-label">
              {plural(book.chapters.length, "chapter", "chapters")}
            </span>
          </div>
          <ol className="gt-chaps" data-gt="chapters">
            {chapters.map(({ chapter, typed, total, mark }) => {
              if (rows == null) {
                return (
                  <li
                    key={chapter}
                    data-gt="chapter"
                    data-gt-chapter={chapter}
                    data-chapter={chapter}
                  >
                    <a
                      className="gt-chap"
                      data-state="wait"
                      href={localeBase(ctx) + readChapterPath(book.id, chapter)}
                    >
                      <span className="gt-chap__top">
                        <b>{chapter}</b>
                      </span>
                      <small>
                        <span className="gt-sr">{challengeCopy.loading}</span>
                        {"\u00a0"}
                      </small>
                    </a>
                  </li>
                );
              }
              const done = mark === "done";
              return (
                <li
                  key={chapter}
                  data-gt="chapter"
                  data-gt-chapter={chapter}
                  data-chapter={chapter}
                  data-done={String(done)}
                  data-gt-done={String(done)}
                >
                  <a
                    className="gt-chap"
                    data-state={mark}
                    href={localeBase(ctx) + readChapterPath(book.id, chapter)}
                  >
                    <span className="gt-chap__top">
                      <b>{chapter}</b>
                      <span data-gt-mark={markOf[mark]}>
                        <span
                          className="gt-sym"
                          data-sym={symOf[mark]}
                          aria-hidden="true"
                        />
                      </span>
                    </span>
                    <small>
                      {done
                        ? "Done"
                        : typed > 0
                          ? `${typed} of ${total} verses`
                          : plural(total, "verse", "verses")}
                    </small>
                  </a>
                </li>
              );
            })}
          </ol>
        </>
      ),
    };
  },
};

const readChapter: Page = {
  path: "/read/{book}/{chapter}",
  render: async (ctx, pack) => {
    const info = bookParam(ctx, pack);
    const chapter = chapterParam(ctx, info.chapters.length);
    const text = await loadBook(pack, info.id);
    const verses = text.chapters[chapter - 1] ?? [];
    return {
      title: `${info.name} ${chapter}`,
      body: (
        <>
          <h1>
            {info.name} {chapter}
          </h1>
          <div className="gt-chapter gt-stack">
            <nav className="gt-crumbs" aria-label="Breadcrumb">
              <a href={localeBase(ctx) + GutentypePaths.read}>
                <span className="gt-sym" data-sym="left" aria-hidden="true" />
                All books
              </a>
              <span>/</span>
              <a href={localeBase(ctx) + readBookPath(info.id)}>{info.name}</a>
            </nav>
            <div data-gt="verses">
              {verses.map((verse, i) =>
                verse === "" ||
                pack.isOmitted(info.id, chapter, i + 1) ? null : (
                  <div
                    key={i}
                    className="gt-v"
                    data-gt="verse"
                    data-verse={i + 1}
                  >
                    <span className="gt-v__n" data-gt="verse-number">
                      {i + 1}
                    </span>
                    <p>{verse}</p>
                  </div>
                ),
              )}
            </div>
          </div>
        </>
      ),
    };
  },
};

function shareCard(ctx: Ctx): ShareCard {
  const card = parseShareCard(ctx.request.query);
  if (card == null) throw new NotFoundError();
  return card;
}

/** As the app draws it (Read.module.less, `.standing`): part of the card, so it shrinks with it. */
const standingStyle = {
  margin: 0,
  color: "var(--screen-hi)",
  font: "700 2.9cqi / 1 var(--hand)",
} as const;

const share: Page = {
  path: "/share",
  render: (ctx) => {
    const card = shareCard(ctx);
    const lines = shareLines(card);
    const strip = card.bible?.books;
    const canonicalUrl = ctx.container.get<string>("canonicalUrl");
    const image = `${String(new URL("/share.png", canonicalUrl))}?${card.query}&v=${sharePictureVersion}`;
    return {
      title: `${lines.book} finished`,
      noindex: true,
      meta: [
        { property: "og:title", content: `${lines.book}, finished` },
        {
          property: "og:description",
          content: `${lines.translation}. ${lines.speed}, ${lines.accuracy}, ${lines.date}.`,
        },
        // Each card is its own object for social previews: og:url keeps the card's fields (review, 2026-11-02).
        {
          property: "og:url",
          content: `${String(new URL(ctx.request.path, canonicalUrl))}?${card.query}`,
        },
        { property: "og:image", content: image },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      body: (
        <>
          <h1>{lines.book}</h1>
          <section className="gt-stack" data-gt="share">
            <div className="gt-head">
              <h2 className="gt-h2">You finished {lines.book}</h2>
              <span className="gt-label">The card you can share</span>
            </div>
            <div
              className={`gt-share gt-screen gt-screen--box${strip != null ? " gt-share--bible" : ""}`}
            >
              <div>
                <div className="gt-share__top">
                  <p className="gt-kicker">Finished · {lines.translation}</p>
                  <span className="gt-share__site">gutentype.app</span>
                </div>
                <p className="gt-share__title" style={titleLetters(lines.book)}>
                  {lines.book}
                </p>
              </div>
              {lines.standing != null && (
                <div className="gt-share__bible">
                  <p style={standingStyle} data-gt="share-standing">
                    {lines.standing}
                  </p>
                  {strip != null && (
                    <BookStrip
                      books={stripFrom(strip, card.pack)}
                      here={card.book.id}
                    />
                  )}
                </div>
              )}
              <div className="gt-share__foot">
                <ul className="gt-readouts">
                  {shareCardReadouts(card).map((item) => (
                    <li key={item.label} className="gt-readout gt-readout--lg">
                      <b>{item.value}</b>
                      <small>{item.label}</small>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="gt-hint">
              {lines.book} · {lines.speed} · {lines.accuracy} · {lines.date}
              {lines.standing != null && ` · ${lines.standing}`}
            </p>
            <img
              src={image}
              alt={[
                `${lines.book}, finished: ${lines.speed}`,
                lines.accuracy,
                ...(lines.standing != null ? [lines.standing] : []),
              ].join(", ")}
              width={600}
              height={315}
            />
          </section>
        </>
      ),
    };
  },
};

const translations: Page = {
  path: "/translations",
  render: (ctx, active) => {
    const copy = translationsCopy();
    return {
      title: copy.title,
      body: (
        <>
          <h1>{copy.title}</h1>
          <p className="gt-lead">{copy.intro}</p>
          <ul className="gt-stack" data-gt="packs">
            {copy.packs.map((p) => (
              <li
                key={p.id}
                className="gt-card gt-stack"
                style={{ padding: "18px 20px" }}
                data-gt="pack"
                data-pack={p.id}
                data-active={String(p.id === active.id)}
              >
                <div className="gt-head">
                  <h2 className="gt-h2 gt-h2--sm">
                    {p.label} ({p.short})
                  </h2>
                  {p.id === active.id && <span className="gt-tag">Active</span>}
                </div>
                <p>{p.license}</p>
                <p className="gt-hint">
                  Source: <a href={p.sourceUrl}>{p.sourceUrl}</a>
                </p>
              </li>
            ))}
          </ul>
        </>
      ),
    };
  },
};

const privacy: Page = {
  path: "/privacy",
  render: () => ({
    title: privacyCopy.title,
    body: (
      <>
        <h1>{privacyCopy.title}</h1>
        {privacyCopy.sections.map((s) => (
          <section key={s.heading} className="gt-stack">
            <div className="gt-head">
              <h2 className="gt-h2 gt-h2--sm">{s.heading}</h2>
            </div>
            {s.paragraphs.map((p, i) => (
              <p key={i} className="gt-lead">
                {p}
              </p>
            ))}
          </section>
        ))}
      </>
    ),
  }),
};

const help: Page = {
  path: "/help",
  render: () => ({
    title: helpCopy.title,
    body: (
      <>
        <h1>{helpCopy.title}</h1>
        {helpCopy.sections.map((s) => (
          <section key={s.heading} className="gt-stack">
            <div className="gt-head">
              <h2 className="gt-h2 gt-h2--sm">{s.heading}</h2>
            </div>
            {s.paragraphs.map((p, i) => (
              <p key={i} className="gt-lead">
                {p}
              </p>
            ))}
          </section>
        ))}
      </>
    ),
  }),
};

const donate: Page = {
  path: "/donate",
  render: () => ({
    title: donateCopy.title,
    body: (
      <>
        <h1>{donateCopy.title}</h1>
        <div className="gt-card gt-stack" style={{ padding: "20px 22px" }}>
          {donateCopy.paragraphs.map((p, i) => (
            <p key={i} className="gt-lead">
              {p}
            </p>
          ))}
        </div>
      </>
    ),
  }),
};

const account: Page = {
  path: "/account",
  render: () => ({
    title: "Account",
    noindex: true,
    body: <h1>Account</h1>,
  }),
};

export const gutentypePages: readonly Page[] = [
  home,
  learn,
  learnScore,
  learnDrill,
  leaderboard,
  year,
  readIndex,
  readBook,
  readChapter,
  share,
  translations,
  privacy,
  donate,
  help,
  account,
];

function localized(path: string) {
  return `/{locale:${localePattern}}${path === "/" ? "" : path}`;
}

const sharePngRoute: Middleware<RouterState & AuthState> = async (ctx) => {
  const png = await sharePng(shareCard(ctx as Ctx));
  ctx.response.type = "image/png";
  ctx.response.headers.set(
    "Cache-Control",
    "public, max-age=31536000, immutable",
  );
  ctx.response.body = png;
};

/** Learn's address before the front page became the challenge (ISC-98): it goes to Learn, in the same language. */
const oldLearnRoute: Middleware<RouterState & AuthState> = (ctx) => {
  const { querystring } = ctx.request;
  ctx.response.redirect(
    localeBase(ctx as Ctx) + learn.path + (querystring && `?${querystring}`),
    301,
  );
};

/** GET routes for every Gutentype page, each also under `/{locale}`, plus `/share.png` and Learn's old address. */
export function pageRoutes(): RouteOptions[] {
  const routes: RouteOptions[] = [];
  for (const page of gutentypePages) {
    routes.push({
      path: page.path,
      method: "GET",
      middleware: (ctx: any) => renderPage(ctx, page, defaultLocale),
    });
    routes.push({
      path: localized(page.path),
      method: "GET",
      middleware: async (ctx: any) => {
        const locale = String(ctx.state.params.locale) as LocaleId;
        if (!allLocales.includes(locale)) throw new NotFoundError();
        await renderPage(ctx, page, locale);
      },
    });
  }
  routes.push({
    path: "/share.png",
    method: "GET",
    middleware: sharePngRoute as any,
  });
  routes.push({
    path: localized("/share.png"),
    method: "GET",
    middleware: sharePngRoute as any,
  });
  for (const path of ["/index", localized("/index")]) {
    routes.push({ path, method: "GET", middleware: oldLearnRoute as any });
  }
  return routes;
}
