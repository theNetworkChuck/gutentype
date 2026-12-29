import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Flow, type Visit } from "./flows.ts";
import { currentText } from "./typing-speed.ts";

const address = "/read/john/1";

/** Start signed out in the flow's empty context. Keep the block in place until that context is destroyed. */
async function openChapter(visit: Visit, keyboard: boolean) {
  const { page, width } = visit;
  if (visit.token != null) throw new Error("Read checks must be signed out");
  await page.call("Network.enable");
  await page.call("Network.setBlockedURLs", { urls: ["*/_/count/*"] });
  await page.call("Emulation.setEmulatedMedia", {
    features: [
      {
        name: "prefers-reduced-motion",
        value: keyboard ? "reduce" : "no-preference",
      },
    ],
  });
  const height = width === 390 ? 844 : 900;
  if (keyboard) await page.touchScreen({ width, height });
  // Let Chrome load its grayscale filter before blocking every request.
  await page.call("Emulation.setEmulatedVisionDeficiency", {
    type: "achromatopsia",
  });
  await visit.goTo(address);
  await visit.check("the chapter is ready", currentText);
  await visit.check(
    "the full layout viewport",
    `innerWidth === ${width} && innerHeight === ${height}`,
  );
  await page.evaluate("document.fonts.ready.then(() => true)");
  // No attempted write, even a new kind of ping, can leave the page while it types.
  await page.call("Network.setBlockedURLs", { urls: ["*"] });
  const blocked = await page.evaluate(
    'fetch("/robots.txt", {cache:"no-store"}).then(() => false, () => true)',
  );
  if (!blocked) throw new Error("Network still open before typing");
  if (keyboard) {
    // The chapter can already have focus on load. Require a fresh focus event from the tap.
    await page.evaluate(`document.querySelector("[data-gt-active-verse] textarea")
      .addEventListener("focus", event => { window.gtTapFocused = event.target; }, { once: true })`);
    await page.tap('document.querySelector("[data-gt-active-verse] div[dir]")');
    await visit.check(
      "the tap focuses the active verse before the keyboard opens",
      'window.gtTapFocused === document.activeElement && document.activeElement.matches("[data-gt-active-verse] textarea")',
    );
    // Chrome has no software keyboard here. Shorten only the visual viewport, leaving the layout viewport intact.
    await page.evaluate(`(() => {
      Object.defineProperty(visualViewport, "height", { value: 390 });
      visualViewport.dispatchEvent(new Event("resize"));
      const cover = document.createElement("div");
      cover.style.cssText = "position:fixed;inset:390px 0 0;background:#333;pointer-events:none;z-index:100";
      document.body.append(cover);
    })()`);
    await visit.check(
      "a keyboard inset and reduced motion",
      'visualViewport.height === 390 && innerHeight > 390 && matchMedia("(prefers-reduced-motion: reduce)").matches',
    );
  } else {
    await visit.startTyping();
  }
}

type Frame = {
  verse: number;
  hits: number;
  row: number;
  y: number;
  height: number;
  distance: number;
  error: number;
};

// Measure the painted block cursor, independent of the scroll calls. Allow for the top of the document,
// never for the bottom: the final verse needs enough room to reach the middle, too.
const frame = `new Promise(resolve => requestAnimationFrame(resolve)).then(() => {
  const verse = document.querySelector("[data-gt-active-verse]");
  const cursor = verse.querySelector(".gt-typing-line > span");
  const {top, bottom, height} = cursor.getBoundingClientRect();
  const start = Math.max(visualViewport.offsetTop, document.querySelector('[data-gt="nav"]').getBoundingClientRect().bottom);
  const end = visualViewport.offsetTop + visualViewport.height;
  if (!(height > 0 && top >= start && bottom <= end)) throw new Error("Hidden caret at " + [top,bottom,start,end]);
  const middle = (top + bottom) / 2;
  const center = (start + end) / 2;
  const target = Math.min(center, middle + scrollY);
  return {
    verse: Number(verse.dataset.gtActiveVerse),
    hits: [...verse.querySelectorAll('span[style*="--textinput--hit__color"]')]
      .reduce((n, span) => n + [...span.textContent].length, 0),
    row: cursor.offsetTop, y: scrollY, height,
    distance: Math.abs(middle - center), error: Math.abs(middle - target),
  };
})`;

async function typeRange(
  visit: Visit,
  out: string,
  id: string,
  keyboard: boolean,
  first: number,
  last: number,
) {
  const { page, width } = visit;
  let worstDistance = 0;
  let worstError = 0;
  const measure = async () => {
    const now = await page.evaluate<Frame>(frame);
    worstDistance = Math.max(worstDistance, now.distance);
    worstError = Math.max(worstError, now.error);
    return now;
  };
  let previous = await measure();
  let worstSettled = previous.error;
  let wraps = 0;
  let slides = 0;
  let count = 0;
  for (let verse = first; verse <= last; verse++) {
    if (
      previous.verse !== verse ||
      previous.hits !== 0 ||
      previous.error > 0.5
    ) {
      throw new Error(
        `Wrong start for verse ${verse}: ${JSON.stringify(previous)}`,
      );
    }
    const keys = await visit.keys();
    for (const [i, key] of keys.entries()) {
      const finished = i === keys.length - 1;
      if (finished && verse === last) {
        await writeFile(
          join(out, `${id}-v${verse}-gray-${width}.png`),
          await page.screenshot({ full: false }),
        );
      }
      await page.press(key);
      count++;
      let now = await measure();
      // After verse 51 the first untyped verse is 13.
      const next = verse === 51 ? 13 : verse + 1;
      const where = `Verse ${verse}, key ${i + 1}`;
      if (
        now.verse !== (finished ? next : verse) ||
        now.hits !== (finished ? 0 : i + 1)
      ) {
        throw new Error(
          `${where} did not advance correctly: ${JSON.stringify(now)}`,
        );
      }
      const wrapped = !finished && now.row !== previous.row;
      if (wrapped) wraps++;
      if (!finished && !wrapped && now.y !== previous.y) {
        throw new Error(`${where} scrolled on the same line`);
      }
      // Only a wrap may slide, at most one line. Verse changes and reduced motion must be right on the first frame.
      // The cursor's offset and the scroll position are rounded to CSS pixels separately.
      if (
        wrapped && !keyboard
          ? Math.round(now.error) > Math.ceil(now.height)
          : now.error > 0.5
      ) {
        throw new Error(`${where} off center: ${JSON.stringify(now)}`);
      }
      if (wrapped && !keyboard) {
        const until = Date.now() + 1000;
        let sliding = false;
        while (now.error > 0.5 && Date.now() < until) {
          if (now.y !== previous.y) sliding = true;
          now = await measure();
        }
        if (now.error > 0.5)
          throw new Error(`${where} did not settle in the middle`);
        if (sliding) slides++;
      }
      worstSettled = Math.max(worstSettled, now.error);
      previous = now;
    }
  }
  if (!wraps) throw new Error("Did not exercise a line wrap");
  if (!keyboard && !slides) throw new Error("No wrap slid to the middle");
  console.log(
    `${id} ${width}, John 1:${first}-${last}: ${count} keys, ${wraps} wraps, ${slides} slides, ` +
      `max distance (px) from middle ${worstDistance}, reachable middle ${worstError}, settled ${worstSettled}`,
  );
}

function middle(keyboard: boolean): Flow {
  const id = keyboard ? "read-middle-phone" : "read-middle";
  return {
    id,
    address,
    fresh: true,
    windowOnly: true,
    reach:
      "Type John 1:1–12, select verse 50 and type through verse 51, signed out with requests blocked.",
    can: "Keep typing in the middle of the screen through line wraps and verse changes.",
    proof: keyboard
      ? "With 390 px left above a simulated keyboard and reduced motion, every key puts the caret between the bar and keyboard, centered immediately wherever possible."
      : "Each key keeps the caret within one line of the visible middle, up to the top scroll limit. Only wraps may slide. The last verses reach the middle.",
    run: async (visit, out) => {
      await openChapter(visit, keyboard);
      await typeRange(visit, out, id, keyboard, 1, 12);
      await visit.page.click(
        "document.querySelector('[data-gt-verse=\"50\"] button')",
      );
      await typeRange(visit, out, id, keyboard, 50, 51);
    },
  };
}

export const readMiddleFlows: readonly Flow[] = [middle(false), middle(true)];
