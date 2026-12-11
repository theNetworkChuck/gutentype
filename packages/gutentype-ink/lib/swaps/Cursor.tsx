import {
  CaretMovementStyle,
  CaretShapeStyle,
  type TextDisplaySettings,
} from "@keybr/textinput";
import { findCursor } from "@keybr/textinput-ui/lib/chars.tsx";
import { getCursorStyle } from "@keybr/textinput-ui/lib/styles.ts";
import {
  Component,
  createRef,
  type CSSProperties,
  type ReactNode,
} from "react";

/*
 * Swapped in for Keybr's textinput-ui/lib/Cursor.tsx. It looks and moves the same, and costs less on every key
 * (ISC-89):
 *
 * - The caret takes its letter before anything is measured, not after. A block caret (our default) shows the letter
 *   under it, and writing that between two measurements made the browser lay the page out one more time.
 * - The text is held in a box of a known height, so a typed letter is laid out inside that box and the rest of the
 *   page is left alone.
 *
 * It also finds its letter in a word that goes over several rows (TextLines.module.less).
 */
export class Cursor extends Component<{
  readonly settings: TextDisplaySettings;
  readonly children: ReactNode;
}> {
  static displayName = "GutentypeInkCursor";

  readonly #containerRef = createRef<HTMLDivElement>();
  readonly #cursorRef = createRef<HTMLSpanElement>();
  readonly #textRef = createRef<HTMLDivElement>();
  #resize: ResizeObserver | null = null;
  /** The height the text had when it was put in a box of that height; null while there is no such box. */
  #held: number | null = null;
  #initial = true;
  #animation: Animation | null = null;

  override componentDidMount() {
    this.#position();
    const text = this.#textRef.current;
    if (text != null) {
      // Called between layout and paint whenever the text gets another height: more of it, another width or font.
      this.#resize = new ResizeObserver((entries) => {
        const size = entries.at(-1)?.borderBoxSize[0];
        if (size != null) {
          this.#hold(size.blockSize);
          this.#position(); // Its letters may be elsewhere now.
        }
      });
      this.#resize.observe(text);
    }
  }

  override componentDidUpdate() {
    this.#position();
  }

  override componentWillUnmount() {
    this.#resize?.disconnect();
    if (this.#animation != null) {
      this.#animation.cancel();
    }
  }

  #hold(height: number) {
    const container = this.#containerRef.current;
    const text = this.#textRef.current;
    if (container != null && text != null) {
      const { offsetWidth, offsetHeight } = text;
      container.style.contain = "layout size";
      container.style.blockSize = `${height}px`;
      this.#held = offsetHeight;
      // Where the page takes its width from the text (the typing test), a box would leave it none.
      if (text.offsetWidth !== offsetWidth) {
        this.#letGo();
      }
    }
  }

  #letGo() {
    const container = this.#containerRef.current;
    if (container != null) {
      container.style.contain = "";
      container.style.blockSize = "";
      this.#held = null;
    }
  }

  #position() {
    const container = this.#containerRef.current;
    const cursor = this.#cursorRef.current;
    if (container != null && cursor != null) {
      const char = findCursor(container);
      if (char != null) {
        this.#move(cursor, char);
      } else {
        this.#hide(cursor);
      }
    }
  }

  #move(cursor: HTMLElement, char: HTMLElement) {
    const {
      caretShapeStyle,
      caretMovementStyle,
      language: { direction },
    } = this.props.settings;

    const { style } = cursor;

    const from = window.getComputedStyle(char);
    style.fontFamily = from.fontFamily;
    style.fontSize = from.fontSize;
    style.fontStyle = from.fontStyle;
    style.fontWeight = from.fontWeight;
    style.fontVariant = from.fontVariant;
    style.fontKerning = from.fontKerning;
    style.lineHeight = from.lineHeight;

    cursor.textContent =
      caretShapeStyle === CaretShapeStyle.Block ? char.textContent : "";

    const fromLeft = cursor.offsetLeft;
    const fromTop = cursor.offsetTop;

    // A word too long for a line is in several rows, as high as each other.
    const word = char.parentElement!;
    const { offsetTop: wordTop, offsetHeight: wordHeight } = word;
    const rows = Math.round(wordHeight / parseFloat(from.lineHeight)) || 1;
    const start = word.firstElementChild as HTMLElement;

    const x = char.offsetLeft;
    const y = wordTop + (char.offsetTop - start.offsetTop);
    const w = char.offsetWidth;
    const h = wordHeight / rows;

    // A text that has just got another height leaves its box at once, so that nobody measures a page with the old one.
    if (
      this.#held != null &&
      this.#held !== this.#textRef.current?.offsetHeight
    ) {
      this.#letGo();
    }

    let left: number;
    let top: number;

    switch (caretShapeStyle) {
      case CaretShapeStyle.Block:
        style.display = "block";
        style.borderWidth = "";
        style.width = "";
        style.height = "";
        left = x;
        top = y;
        break;

      case CaretShapeStyle.Box:
        style.display = "block";
        style.borderWidth = "1px";
        style.width = `${w + 4}px`;
        style.height = `${h + 4}px`;
        left = x - 2;
        top = y - 2;
        break;

      case CaretShapeStyle.Line:
        style.display = "block";
        style.borderWidth = "";
        style.width = "2px";
        style.height = `${h}px`;
        switch (direction) {
          case "ltr":
            left = x - 2;
            break;
          case "rtl":
            left = x + w;
            break;
        }
        top = y;
        break;

      case CaretShapeStyle.Underline:
        style.display = "block";
        style.borderWidth = "";
        style.width = `${w}px`;
        style.height = "2px";
        left = x;
        top = y + h - 2;
        break;
    }

    style.left = `${left}px`;
    style.top = `${top}px`;

    if (this.#initial || caretMovementStyle !== CaretMovementStyle.Smooth) {
      if (this.#animation != null) {
        this.#animation.cancel();
        this.#animation = null;
      }
    } else {
      if (this.#animation != null) {
        this.#animation.cancel();
        this.#animation = null;
      } else {
        this.#animation = cursor.animate(
          [
            {
              left: `${fromLeft}px`,
              top: `${fromTop}px`,
            },
            {
              left: `${left}px`,
              top: `${top}px`,
            },
          ],
          {
            duration: wpmToDuration(120),
            iterations: 1,
            easing: "linear",
          },
        );
        const clear = () => {
          this.#animation = null;
        };
        this.#animation.onfinish = clear;
        this.#animation.oncancel = clear;
        this.#animation.onremove = clear;
      }
    }

    this.#initial = false;
  }

  #hide(cursor: HTMLElement) {
    const { style } = cursor;

    cursor.textContent = "";

    style.display = "none";
    style.left = "";
    style.top = "";
    style.width = "";
    style.height = "";

    this.#initial = true;
  }

  override render(): ReactNode {
    return (
      <div ref={this.#containerRef} style={containerStyle}>
        <span
          ref={this.#cursorRef}
          style={{
            ...cursorStyle,
            ...getCursorStyle(this.props.settings.caretShapeStyle),
          }}
        />
        <div ref={this.#textRef} style={textStyle}>
          {this.props.children}
        </div>
      </div>
    );
  }
}

const containerStyle = {
  display: "block",
  position: "relative",
} satisfies CSSProperties;

const textStyle = {
  display: "flow-root", // Its height includes the margins of its lines.
} satisfies CSSProperties;

const cursorStyle = {
  display: "block",
  position: "absolute",
  left: 0,
  top: 0,
  width: 0,
  height: 0,
} satisfies CSSProperties;

function wpmToDuration(wpm: number): number {
  return Math.round(1000 / ((wpm * 5) / 60));
}
