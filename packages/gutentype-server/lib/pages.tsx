import { readFile } from "node:fs/promises";
import { type Context, type Middleware } from "@fastr/core";
import { NotFoundError } from "@fastr/errors";
import { type RouteOptions, type RouterState } from "@fastr/middleware-router";
import {
  countBible,
  findNextVerse,
} from "@gutentype/challenge/lib/bible-count.ts";
import { type NextVerse } from "@gutentype/challenge/lib/contract.ts";
import { challengeCopy, formatCount } from "@gutentype/challenge/lib/copy.ts";
import {
  activePackFromJson,
  type BookInfo,
  challengeLine,
  donateCopy,
  helpCopy,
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
import { loadReadProgress, type VerseRow } from "./read.ts";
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
                <main data-gt="page">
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

type MarkState = "done" | "partial" | "none";

const markState = (done: boolean, typed: number): MarkState =>
  done ? "done" : typed > 0 ? "partial" : "none";

const kitState = (state: MarkState) =>
  state === "done" ? "done" : state === "partial" ? "work" : "new";

const stateSym = (state: MarkState) =>
  state === "done" ? "tick" : state === "partial" ? "half" : "ring";

type ChapterProgress = {
  readonly chapter: number;
  readonly typed: number;
  readonly total: number;
  readonly done: boolean;
};

type BookProgress = {
  readonly chapters: readonly ChapterProgress[];
  readonly chaptersDone: number;
  readonly typed: number;
  readonly total: number;
  readonly done: boolean;
};

async function loadProgressRows(
  ctx: Ctx,
  pack: Pack,
): Promise<readonly VerseRow[]> {
  const { user } = ctx.state;
  if (user == null) return [];
  return await loadReadProgress(user.id!, pack);
}

function bookProgress(
  rows: readonly VerseRow[],
  pack: Pack,
  book: BookInfo,
): BookProgress {
  const typed = new Set<string>();
  for (const r of rows) {
    if (r.book === book.id) {
      typed.add(`${r.chapter}:${r.verse}`);
    }
  }
  const chapters: ChapterProgress[] = [];
  let chaptersDone = 0;
  let typedAll = 0;
  let totalAll = 0;
  book.chapters.forEach((count, index) => {
    const chapter = index + 1;
    let n = 0;
    let total = 0;
    for (let v = 1; v <= count; v++) {
      if (pack.isOmitted(book.id, chapter, v)) continue;
      total += 1;
      if (typed.has(`${chapter}:${v}`)) n += 1;
    }
    const done = n === total && total > 0;
    if (done) chaptersDone += 1;
    typedAll += n;
    totalAll += total;
    chapters.push({ chapter, typed: n, total, done });
  });
  return {
    chapters,
    chaptersDone,
    typed: typedAll,
    total: totalAll,
    done: chaptersDone === book.chapters.length,
  };
}

function nextUntypedVerse(
  rows: readonly VerseRow[],
  pack: Pack,
  book: BookInfo,
): { readonly chapter: number; readonly verse: number } | null {
  const typed = new Set<string>();
  for (const r of rows) {
    if (r.book === book.id) {
      typed.add(`${r.chapter}:${r.verse}`);
    }
  }
  for (let chapter = 1; chapter <= book.chapters.length; chapter++) {
    const count = book.chapters[chapter - 1] ?? 0;
    for (let verse = 1; verse <= count; verse++) {
      if (
        !pack.isOmitted(book.id, chapter, verse) &&
        !typed.has(`${chapter}:${verse}`)
      ) {
        return { chapter, verse };
      }
    }
  }
  return null;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "Done" is a word, not a color (ISC-5). */
const DoneMark = ({ done }: { readonly done: boolean }) =>
  done ? <span data-gt="done"> · done</span> : null;

// The pages.

/**
 * The front page (ISC-98). Signed out, the server knows nothing of what a person typed: it says how much there is to
 * type and links to every book, and the browser puts the person's own count and Continue in its place.
 */
const home: Page = {
  path: "/",
  render: async (ctx, pack) => {
    const rows = (
      await Promise.all(
        [...Pack.ALL].map((pack) => loadProgressRows(ctx, pack)),
      )
    ).flat();
    const { typed, total, testaments } = countBible(rows, pack);
    const next = ctx.state.user != null ? findNextVerse(rows, pack) : null;
    const description = challengeLine(pack, formatCount(total));
    return {
      title: challengeCopy.title,
      meta: [
        { name: "description", content: description },
        { property: "og:description", content: description },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      band: (
        <div className="gt-wrap gt-front">
          <div className="gt-front__count">
            <h1 className="gt-kicker">{challengeCopy.title}</h1>
            <div className="gt-bible gt-bible--lead">
              <div className="gt-bible__n">
                <b>{formatCount(typed > 0 ? typed : total)}</b>{" "}
                <span>
                  {typed > 0
                    ? challengeCopy.ofTotalTyped(total)
                    : challengeCopy.toType}
                </span>
              </div>
            </div>
            <p className="gt-front__pack" data-gt="label">
              {translationLabel(pack)}
            </p>
          </div>
          <div className="gt-front__go">
            <a
              className="gt-btn gt-btn--main gt-btn--lg gt-go"
              href={
                next != null
                  ? readChapterPath(next.book.id, next.chapter)
                  : "/read"
              }
            >
              {next != null ? nextText(next) : challengeCopy.allBooks}
            </a>
          </div>
        </div>
      ),
      body: testaments.map(({ id, books }) => (
        <section key={id} className="gt-stack">
          <h2 className="gt-h2">{challengeCopy.testament[id]}</h2>
          <ul className="gt-shelf" data-gt="books">
            {books.map(({ book, mark }) => (
              <li key={book.id} data-gt-book={book.id}>
                <a
                  className="gt-spine"
                  data-state={mark}
                  href={readBookPath(book.id)}
                >
                  <b>{book.name}</b>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )),
    };
  },
};

const nextText = ({ kind, book, chapter, verse }: NextVerse) =>
  (kind === "start" ? challengeCopy.startAt : challengeCopy.continueAt)(
    book.name,
    chapter,
    verse,
  );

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

const oldTestamentCount = 39;

/** The book to type next, at the top of `/read`. */
function offerCard(rows: readonly VerseRow[], pack: Pack): ReactNode {
  const book = offeredBook(
    pack,
    rows,
    (book) => nextUntypedVerse(rows, pack, book) == null,
  );
  if (book == null) {
    return (
      <article className="gt-card gt-keep" data-gt="keep">
        <div>
          <span className="gt-label">{offerCopy.finished}</span>
          <h2 className="gt-keep__name">{offerCopy.everyBook}</h2>
          <p className="gt-hint">
            {offerCopy.everyBookDone(pack.info.books.length)}
          </p>
        </div>
      </article>
    );
  }
  const progress = bookProgress(rows, pack, book);
  const next = nextUntypedVerse(rows, pack, book)!;
  const chapter = progress.chapters[next.chapter - 1];
  return (
    <article className="gt-card gt-keep" data-gt="keep">
      <div>
        <span className="gt-label">
          {offerCopy.label(book, progress.typed)}
        </span>
        <h2 className="gt-keep__name">{book.name}</h2>
        <p className="gt-hint">
          {chapter.typed} of {chapter.total} verses typed in chapter{" "}
          {next.chapter} · {progress.chaptersDone} of {book.chapters.length}{" "}
          chapters done
        </p>
      </div>
      <div className="gt-keep__side">
        <a
          className="gt-btn gt-btn--main gt-btn--lg"
          href={readChapterPath(book.id, next.chapter)}
        >
          {progress.typed > 0
            ? `Continue at ${book.name} ${next.chapter}:${next.verse}`
            : `Start ${book.name}`}
        </a>
      </div>
    </article>
  );
}

const readIndex: Page = {
  path: "/read",
  render: async (ctx, pack) => {
    const rows = await loadProgressRows(ctx, pack);
    const books = pack.info.books;
    const oldTestament = books.slice(0, oldTestamentCount);
    const newTestament = books.slice(oldTestamentCount);
    const renderBook = (book: BookInfo) => {
      const bp = bookProgress(rows, pack, book);
      const total = book.chapters.length;
      const state = markState(bp.done, bp.typed);
      return (
        <li
          key={book.id}
          data-gt="book"
          data-gt-book={book.id}
          data-book={book.id}
          data-done={String(bp.done)}
        >
          <a
            className="gt-book"
            data-state={kitState(state)}
            href={readBookPath(book.id)}
          >
            <span data-gt-mark={state}>
              <span
                className="gt-sym"
                data-sym={stateSym(state)}
                aria-hidden="true"
              />
            </span>
            <b>{book.name}</b>
            <small>
              {bp.chaptersDone} of {total}
              <DoneMark done={bp.done} />
              {state === "partial" && (
                <span className="gt-sr">, in progress</span>
              )}
            </small>
          </a>
        </li>
      );
    };

    return {
      title: "Read",
      body: (
        <>
          <h1>Read</h1>
          {offerCard(rows, pack)}
          <div className="gt-stack">
            <div className="gt-row">
              <div className="gt-head">
                <h2 className="gt-h2">Old Testament</h2>
                <span className="gt-label">
                  {oldTestament.length} books · the count is chapters done
                </span>
              </div>
              <ul className="gt-legend">
                <li>
                  <span className="gt-sym" data-sym="tick" aria-hidden="true" />
                  finished
                </li>
                <li>
                  <span className="gt-sym" data-sym="half" aria-hidden="true" />
                  in progress
                </li>
                <li>
                  <span className="gt-sym" data-sym="ring" aria-hidden="true" />
                  not started
                </li>
              </ul>
            </div>
            <ul className="gt-books" data-gt="books" aria-label="Old Testament">
              {oldTestament.map(renderBook)}
            </ul>
          </div>
          {newTestament.length > 0 && (
            <div className="gt-stack">
              <div className="gt-head">
                <h2 className="gt-h2">New Testament</h2>
                <span className="gt-label">{newTestament.length} books</span>
              </div>
              <ul
                className="gt-books"
                data-gt="books"
                aria-label="New Testament"
              >
                {newTestament.map(renderBook)}
              </ul>
            </div>
          )}
        </>
      ),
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
    const rows = await loadProgressRows(ctx, pack);
    const bp = bookProgress(rows, pack, book);
    return {
      title: book.name,
      body: (
        <>
          <h1>{book.name}</h1>
          <nav className="gt-crumbs" aria-label="Breadcrumb">
            <a href="/read">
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
            {bp.chapters.map(({ chapter, typed, total, done }) => {
              const state = markState(done, typed);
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
                    data-state={kitState(state)}
                    href={readChapterPath(book.id, chapter)}
                  >
                    <span className="gt-chap__top">
                      <b>{chapter}</b>
                      <span data-gt-mark={state}>
                        <span
                          className="gt-sym"
                          data-sym={stateSym(state)}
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
              <a href="/read">
                <span className="gt-sym" data-sym="left" aria-hidden="true" />
                All books
              </a>
              <span>/</span>
              <a href={readBookPath(info.id)}>{info.name}</a>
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

const share: Page = {
  path: "/share",
  render: (ctx) => {
    const card = shareCard(ctx);
    const lines = shareLines(card);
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
            <div className="gt-share gt-screen gt-screen--box">
              <div>
                <div className="gt-share__top">
                  <p className="gt-kicker">Finished · {lines.translation}</p>
                  <span className="gt-share__site">gutentype.app</span>
                </div>
                <p className="gt-share__title">{lines.book}</p>
              </div>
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
            </p>
            <img
              src={image}
              alt={`${lines.book}, finished: ${lines.speed}, ${lines.accuracy}`}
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

/** GET routes for every Gutentype page, each also under `/{locale}`, plus `/share.png`. */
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
  return routes;
}
