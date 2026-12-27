import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Flow, type Visit } from "./flows.ts";
import { currentText } from "./typing-speed.ts";

const caret = `span[style*="--textinput-cursor__background-color"]`;
const hit = `span[style*="--textinput--hit__color"]`;
const miss = `span[style*="--textinput--miss__color"]:not([style*="background"])`;
const normal = `span[style*="--textinput__color"]`;
const wrong = `s => s.outlineStyle === "double" && s.outlineWidth === "3px" &&
  s.backgroundColor === "rgb(184, 51, 11)" && s.color === "rgb(255, 248, 236)"`;

async function start(visit: Visit, path: string, skin: string) {
  const { page } = visit;
  if (path === "/learn") {
    await visit.learn();
  } else {
    await visit.goTo(path);
    await visit.check("text to type", currentText);
  }
  await wearSkin(visit, skin);
  await visit.startTyping();
  await page.until(`document.querySelector('${caret}') != null`);
  await page.evaluate(
    `document.querySelector('${caret}').scrollIntoView({block: "center", behavior: "instant"})`,
  );
  return visit.keys();
}

/** Puts the page in a skin with its own switch, which a narrow screen keeps in the menu. */
export async function wearSkin(visit: Visit, skin: string): Promise<void> {
  const { page } = visit;
  if (
    (await page.evaluate("document.documentElement.dataset.color")) !== skin
  ) {
    const folded = await page.evaluate(
      'document.querySelector(".gt-menu-btn").offsetWidth > 0',
    );
    if (folded) await visit.pressButton("Menu");
    await page.click(
      `[...document.querySelectorAll('button')].find(b => b.offsetWidth && b.textContent.trim().toLowerCase() === "${skin}")`,
    );
    if (folded) await visit.pressButton("Menu");
  }
  await visit.check(
    skin,
    `document.documentElement.dataset.color === "${skin}"`,
  );
}

// The wrong key and the ordinary cursor occupy the same place. Keep both
// frames, as well as the legend that shows all five marks at once.
async function capture(visit: Visit, out: string, name: string) {
  const png = await visit.page.screenshot({ full: false });
  await writeFile(join(out, `${name}-${visit.width}.png`), png);
  return png;
}

async function checkLine(visit: Visit, legend: boolean) {
  return visit.page.evaluate<string[]>(`(() => {
    const errors = [];
    const check = (ok, what) => { if (!ok) errors.push(what); };
    const cursor = document.querySelector('${caret}');
    const line = cursor.parentElement;
    const text = line.querySelector("div[dir]").textContent;
    const next = line.querySelector('${normal}');
    const bright = "rgb(255, 226, 168)", dim = "rgb(154, 144, 116)";
    const plain = s => s.color === bright && s.textDecorationLine === "none";
    const typed = s => s.color === dim && s.textDecorationLine === "none";
    const corrected = s => s.color === dim && s.textDecorationLine === "underline" &&
      s.textDecorationStyle === "solid" && s.textDecorationThickness === "2px" &&
      s.textDecorationColor === "rgb(243, 199, 122)" &&
      Math.abs(parseFloat(s.textUnderlineOffset) / parseFloat(s.fontSize) - 0.24) < 0.001;
    const block = s => s.backgroundColor === bright && s.color === "rgb(30, 31, 33)" && s.outlineStyle === "none";
    check(plain(getComputedStyle(next)), "text to type");
    check(typed(getComputedStyle(line.querySelector('${hit}'))), "dim only");
    check(corrected(getComputedStyle(line.querySelector('${miss}'))), "single underline");
    check(text.includes("\\u00a0") && !/[\\ue000\\ue001]/.test(text), "unmarked spaces");
    check(block(getComputedStyle(cursor)) && cursor.textContent.length === 1 &&
      cursor.textContent === next.textContent && cursor.offsetWidth === next.offsetWidth &&
      cursor.offsetHeight > next.offsetHeight && cursor.offsetLeft === next.offsetLeft, "light block on the next letter");
    check(line.getAnimations({subtree:true}).length === 0, "jump without animation");
    for (const e of [line, ...line.querySelectorAll("*")]) {
      const s = getComputedStyle(e);
      if (s.animationName !== "none" || s.transitionDuration !== "0s" ||
          s.filter !== "none" || s.boxShadow !== "none" || s.textShadow !== "none") {
        errors.push("unexpected effect on " + e.tagName);
        break;
      }
    }
    if (${legend}) {
      const samples = document.querySelectorAll(".gt-type__foot .gt-swatch");
      check(samples.length === 5 && [plain, typed, corrected, block, ${wrong}].every(
        (matches, i) => matches(getComputedStyle(samples[i]))), "five matching legend samples");
    }
    return errors;
  })()`);
}

async function typeLine(
  visit: Visit,
  out: string,
  skin: string,
  name: string,
  path: string,
) {
  const keys = await start(visit, path, skin);
  const at = keys.findIndex((key, i) => i >= 3 && key !== " ");
  const end = keys.findIndex((key, i) => i >= 10 && key !== " ");
  await visit.page.press(keys[0]);
  // Look during the first move, before the next key can cancel a slide.
  const moving = await visit.page.evaluate(
    `document.querySelector('${caret}').getAnimations().length`,
  );
  await visit.typeKeys([...keys.slice(1, at), "#", ...keys.slice(at, end)]);
  await visit.checkLetters(end - 1, 1);
  await capture(visit, out, `${name}-${skin}`);
  const errors = await checkLine(visit, path === "/learn");
  if (moving) errors.push("first key slides");
  if (path === "/read/john/1") {
    // Read keeps the letters but removes the cursor when paused.
    const marks = `[${JSON.stringify(hit)}, ${JSON.stringify(miss)}].map(selector => {
      const s = getComputedStyle(document.querySelector(selector));
      return [s.color, s.textDecoration, s.textUnderlineOffset];
    })`;
    const before = await visit.page.evaluate(marks);
    await visit.page.evaluate("document.activeElement.blur()");
    await visit.check(
      "cursor hidden on pause",
      `!document.querySelector('${caret}')`,
    );
    if (
      JSON.stringify(before) !==
      JSON.stringify(await visit.page.evaluate(marks))
    ) {
      errors.push("marks changed on pause");
    }
  }
  return errors.map((error) => `${skin} ${path}: ${error}`);
}

// Sample the actual grayscale frame. Compare the brightest ink of a typed
// word with an upcoming one, away from the cursor and the underline.
async function checkGray(visit: Visit, png: Buffer) {
  await visit.page.evaluate(`(async () => {
    const bytes = Uint8Array.fromBase64("${png.toString("base64")}");
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    function ink(selector) {
      const word = [...document.querySelectorAll(selector)].find(e => e.textContent.trim().length >= 2);
      const { x, y, width, height } = word.getBoundingClientRect();
      const { data } = ctx.getImageData(x, y, width, height);
      let peak = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] !== data[i+1] || data[i] !== data[i+2]) throw new Error("Frame still has hue");
        peak = Math.max(peak, data[i]);
      }
      return peak;
    }
    const typed = ink('${hit}'), next = ink('${normal}');
    if (typed < 100 || next - typed < 50) throw new Error("Indistinct grayscale ink: " + [typed, next]);
  })()`);
}

export const typingFlows: readonly Flow[] = [
  {
    id: "typing-line",
    address: "/learn, /read/john/1, /typing-test",
    reach:
      "Type through a mistake on Learn, Read and the Typing Test in Night and Kraft.",
    can: "Follow a light block that jumps, with no dots between words.",
    proof:
      "All three lines dim typed letters, underline only the correction once and add no motion. The legend matches.",
    fresh: true,
    windowOnly: true,
    run: async (visit, out) => {
      const failures: string[] = [];
      for (const skin of ["night", "kraft"]) {
        for (const [name, path] of [
          ["learn", "/learn"],
          ["read", "/read/john/1"],
          ["test", "/typing-test"],
        ]) {
          failures.push(
            ...(await typeLine(visit, out, skin, `typing-line-${name}`, path)),
          );
        }
      }
      if (failures.length) throw new Error(failures.join(", "));
    },
  },
  {
    id: "typing-line-gray",
    address: "/learn, /read/john/1",
    reach:
      "In grayscale, mistype one letter of John 1:1 and correct it in both skins.",
    can: "Tell the wrong key, cursor, upcoming, typed and corrected letters apart without hue.",
    proof:
      "The wrong key has a double box. The ordinary cursor is filled, the correction has one line and the captured words differ in brightness.",
    fresh: true,
    windowOnly: true,
    run: async (visit, out) => {
      await visit.page.call("Emulation.setEmulatedVisionDeficiency", {
        type: "achromatopsia",
      });
      const failures: string[] = [];
      for (const skin of ["night", "kraft"]) {
        failures.push(
          ...(await typeLine(
            visit,
            out,
            skin,
            "typing-line-gray-legend",
            "/learn",
          )),
        );
        const keys = await start(visit, "/read/john/1", skin);
        await visit.typeKeys([...keys.slice(0, 11), "#"]);
        await visit.checkLetters(11, 0);
        await visit.check(
          "wrong key outlined twice",
          `(${wrong})(getComputedStyle(document.querySelector('[data-gt-miss] ${caret}')))`,
        );
        await capture(visit, out, `typing-line-gray-${skin}-wrong`);
        await visit.typeKeys(keys.slice(11, 25));
        await visit.checkLetters(24, 1);
        const png = await capture(
          visit,
          out,
          `typing-line-gray-${skin}-corrected`,
        );
        await checkGray(visit, png);
        failures.push(...(await checkLine(visit, false)));
      }
      if (failures.length) throw new Error(failures.join(", "));
    },
  },
];
