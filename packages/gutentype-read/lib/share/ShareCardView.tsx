import { BookStrip, stripFrom, titleLetters } from "@gutentype/challenge";
import { type BookInfo, GutentypePaths, Pack } from "@gutentype/content";
import { Heading, Readout, Readouts, Sym } from "@gutentype/ink";
import { clsx } from "clsx";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { readCopy } from "../copy.ts";
import * as styles from "../Read.module.less";
import { type ShareCard, shareCardText, shareUrl } from "./card.ts";
import { downloadShareCard } from "./draw.ts";

type Status = "idle" | "busy" | "copied" | "copy-failed" | "png-failed";

const shortMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function shortDateParts(iso: string): {
  readonly day: string;
  readonly year: string;
} {
  const [y, m, d] = iso.split("-").map(Number);
  return { day: `${shortMonths[m - 1] ?? ""} ${d}`, year: String(y) };
}

function bookVerseCount(pack: Pack, book: BookInfo): number {
  let total = 0;
  book.chapters.forEach((count, index) => {
    const chapter = index + 1;
    for (let verse = 1; verse <= count; verse++) {
      if (!pack.isOmitted(book.id, chapter, verse)) total += 1;
    }
  });
  return total;
}

/** The finished-book card: shown on the page, saved as a PNG drawn here, shared as a URL of its own fields. */
export function ShareCardView({
  card,
}: {
  readonly card: ShareCard;
}): ReactNode {
  const [status, setStatus] = useState<Status>("idle");
  const text = shareCardText(card);
  if (text == null) return null;
  const pack = Pack.ALL.find((p) => p.id === card.pack);
  const book = pack?.book(card.book);
  const chapters = book?.chapters.length ?? 0;
  const verses = pack != null && book != null ? bookVerseCount(pack, book) : 0;
  const dateParts = shortDateParts(card.date);
  const url = shareUrl(card);
  const strip = pack != null ? card.bible?.books : null;

  const handleDownload = () => {
    setStatus("busy");
    downloadShareCard(card).then(
      () => setStatus("idle"),
      () => setStatus("png-failed"),
    );
  };
  const handleCopy = () => {
    const clipboard = globalThis.navigator?.clipboard;
    if (clipboard == null) {
      setStatus("copy-failed");
      return;
    }
    clipboard.writeText(url).then(
      () => setStatus("copied"),
      () => setStatus("copy-failed"),
    );
  };
  return (
    <section
      className={clsx("gt-stack", styles.card)}
      aria-label={readCopy.shareTitle}
      data-gt="share-card"
    >
      <Heading label={readCopy.shareLabel}>You finished {text.book}</Heading>
      <div className={styles.shareWrap}>
        <div
          className={clsx(
            "gt-share gt-screen gt-screen--box",
            strip != null && "gt-share--bible",
          )}
        >
          <div>
            <div className="gt-share__top">
              <p className="gt-kicker">Finished · {text.translation}</p>
              <span className="gt-share__site">gutentype.app</span>
            </div>
            <p className="gt-share__title" style={titleLetters(text.book)}>
              {text.book}
            </p>
          </div>
          {text.standing != null && (
            <div className="gt-share__bible">
              <p className={styles.standing} data-gt="share-standing">
                {text.standing}
              </p>
              {strip != null && (
                <BookStrip books={stripFrom(strip, pack!)} here={card.book} />
              )}
            </div>
          )}
          <div className="gt-share__foot">
            <Readouts>
              <Readout
                large={true}
                value={chapters}
                name={chapters === 1 ? "Chapter" : "Chapters"}
              />
              <Readout large={true} value={verses} name="Verses" />
              <Readout large={true} value={card.wpm} name="Words a minute" />
              <Readout large={true} value={`${card.acc}%`} name="Accuracy" />
              <Readout
                large={true}
                value={dateParts.day}
                name={dateParts.year}
              />
            </Readouts>
          </div>
        </div>
      </div>
      <p className={clsx("gt-hint", styles.shareSummary)} data-gt="share-words">
        {text.book} · {text.speed} · {text.accuracy} · {text.date}
        {text.standing != null && ` · ${text.standing}`}
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className="gt-btn gt-btn--main gt-btn--lg"
          disabled={status === "busy"}
          onClick={handleDownload}
        >
          {status === "busy" ? readCopy.downloading : readCopy.downloadPng}
        </button>
        <button
          type="button"
          className="gt-btn gt-btn--lg"
          onClick={handleCopy}
        >
          {status === "copied" ? (
            <>
              <Sym name="tick" />
              {readCopy.linkCopied}
            </>
          ) : (
            readCopy.copyLink
          )}
        </button>
        <Link className="gt-btn gt-btn--lg" to={GutentypePaths.read}>
          {readCopy.pickNextBook}
        </Link>
        {status === "png-failed" && (
          <span className="gt-hint" role="status">
            {readCopy.downloadFailed}
          </span>
        )}
        {status === "copy-failed" && (
          <span className="gt-hint" role="status">
            {readCopy.copyFailed}
          </span>
        )}
      </div>
      <label className={styles.shareField}>
        <span className="gt-label">{readCopy.shareLink}</span>
        <input
          className={styles.shareInput}
          type="url"
          readOnly={true}
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <p className="gt-hint">{readCopy.shareLinkNote}</p>
    </section>
  );
}
