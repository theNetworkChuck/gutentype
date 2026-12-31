import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/*
 * A small driver for one headless Chrome over the DevTools protocol: its own temporary profile, gone when it closes.
 * Keys are sent as trusted input, which Keybr's production build insists on (it drops events made by a script).
 */

export type Json = Record<string, any>;

export type CdpEvent = {
  readonly method: string;
  readonly params: Json;
  readonly sessionId?: string;
};

const callTimeoutMs = 60_000;

class Connection {
  readonly #socket: WebSocket;
  readonly #pending = new Map<
    number,
    {
      readonly method: string;
      readonly resolve: (value: Json) => void;
      readonly reject: (err: Error) => void;
      readonly timer: NodeJS.Timeout;
    }
  >();
  readonly #listeners = new Set<(event: CdpEvent) => void>();
  #lastId = 0;

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.addEventListener("message", ({ data }) => {
      this.#receive(JSON.parse(String(data)));
    });
    socket.addEventListener("close", () => {
      for (const [id, { method, reject, timer }] of this.#pending) {
        clearTimeout(timer);
        this.#pending.delete(id);
        reject(new Error(`${method}: the browser closed the connection`));
      }
    });
  }

  static open(url: string): Promise<Connection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error("The browser did not answer"));
      }, 15_000);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve(new Connection(socket));
      });
      socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("Cannot connect to the browser"));
      });
    });
  }

  call(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    return new Promise((resolve, reject) => {
      if (this.#socket.readyState !== WebSocket.OPEN) {
        throw new Error(`${method}: the browser closed the connection`);
      }
      const id = ++this.#lastId;
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method}: no answer in ${callTimeoutMs} ms`));
      }, callTimeoutMs);
      this.#pending.set(id, { method, resolve, reject, timer });
      this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  listen(listener: (event: CdpEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  close(): void {
    this.#socket.close();
  }

  #receive(message: any): void {
    if (message.id == null) {
      for (const listener of this.#listeners) {
        listener(message);
      }
      return;
    }
    const call = this.#pending.get(message.id);
    if (call == null) {
      return; // Answered after its timeout.
    }
    clearTimeout(call.timer);
    this.#pending.delete(message.id);
    if (message.error != null) {
      call.reject(new Error(`${call.method}: ${message.error.message}`));
    } else {
      call.resolve(message.result);
    }
  }
}

export type Viewport = {
  readonly width: number;
  readonly height: number;
};

export class Browser {
  readonly #close: () => Promise<void>;

  private constructor(
    readonly version: string,
    readonly connection: Connection,
    close: () => Promise<void>,
    /** Its pages share the profile, so that what they store is there after a restart. */
    readonly keeps: boolean,
  ) {
    this.#close = close;
  }

  /** With `kept`, a folder of the caller's, the profile is still there when the browser has closed. */
  static async launch(chrome: string, kept?: string): Promise<Browser> {
    const profile =
      kept ?? (await mkdtemp(join(tmpdir(), "gutentype-chrome-")));
    await rm(join(profile, "DevToolsActivePort"), { force: true }); // Of the browser before.
    const child = spawn(
      chrome,
      [
        `--user-data-dir=${profile}`,
        "--remote-debugging-port=0",
        "--headless=new",
        "--no-first-run",
        "--no-default-browser-check",
        "--password-store=basic",
        "--use-mock-keychain",
        // A page that is not in front must keep drawing, or nothing can be timed or captured.
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        "--disable-background-timer-throttling",
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    const exited = new Promise<void>((resolve) => {
      child.once("exit", () => {
        resolve();
      });
      child.once("error", () => {
        resolve();
      });
    });
    const stop = async () => {
      child.kill();
      const killed = setTimeout(() => child.kill("SIGKILL"), 5000);
      await exited;
      clearTimeout(killed);
      if (kept == null) {
        await rm(profile, { recursive: true, force: true, maxRetries: 5 });
      }
    };
    try {
      const url = await debuggerUrl(profile);
      const connection = await Connection.open(url);
      const { product } = await connection.call("Browser.getVersion");
      const close = async () => {
        connection.close();
        await stop();
      };
      return new Browser(product, connection, close, kept != null);
    } catch (err) {
      await stop();
      throw err;
    }
  }

  newPage(viewport: Viewport): Promise<Page> {
    return openPage(this.connection, viewport, this.keeps);
  }

  async close(): Promise<void> {
    await this.#close();
  }
}

/**
 * A page in a browser context of its own: no cookie, no local storage and no database from any other page. Or one
 * `inProfile`, which finds what the browser stored before; close that browser, not the page.
 */
export async function openPage(
  connection: Connection,
  viewport: Viewport,
  inProfile = false,
): Promise<Page> {
  const { browserContextId } = inProfile
    ? {}
    : await connection.call("Target.createBrowserContext", {
        disposeOnDetach: true,
      });
  const { targetId } = await connection.call("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const { sessionId } = await connection.call("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const page = new Page(connection, sessionId, browserContextId);
  await page.call("Page.enable");
  await page.call("Runtime.enable");
  await page.call("Emulation.setFocusEmulationEnabled", { enabled: true });
  // Like a phone, and like a desktop browser's overlay scrollbars: the page is as wide as the window.
  await page.call("Emulation.setScrollbarsHidden", { hidden: true });
  await page.resize(viewport);
  return page;
}

/** Chrome writes the port it picked, and the path of its debugger, into its profile. */
async function debuggerUrl(profile: string): Promise<string> {
  const file = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 150; i++) {
    const [port, path] = (await readFile(file, "utf8").catch(() => "")).split(
      "\n",
    );
    if (port && path) {
      return `ws://127.0.0.1:${port}${path}`;
    }
    await delay(100);
  }
  throw new Error("Chrome did not start in 15 seconds");
}

export class Page {
  constructor(
    readonly connection: Connection,
    readonly sessionId: string,
    readonly browserContextId: string,
  ) {}

  call(method: string, params: Json = {}): Promise<Json> {
    return this.connection.call(method, params, this.sessionId);
  }

  listen(listener: (event: CdpEvent) => void): () => void {
    return this.connection.listen((event) => {
      if (event.sessionId === this.sessionId) {
        listener(event);
      }
    });
  }

  /** `screen.width` follows the page's width too. */
  async resize({ width, height }: Viewport): Promise<void> {
    await this.call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      screenWidth: width,
      screenHeight: height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  /** The same window on a phone or a tablet: fingers, no mouse. */
  async touchScreen({ width, height }: Viewport): Promise<void> {
    await this.call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      screenWidth: width,
      screenHeight: height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await this.call("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 5,
    });
  }

  async goTo(url: string): Promise<void> {
    await this.#load("Page.navigate", { url });
  }

  async reload(): Promise<void> {
    await this.#load("Page.reload");
  }

  /** Waits for the answer and for the load event at once: whichever fails first, both are waited for. */
  async #load(method: string, params: Json = {}): Promise<void> {
    const load = this.#next("Page.loadEventFired");
    const asked = this.call(method, params).then(
      ({ errorText, isDownload, loaderId }) => {
        if (isDownload) {
          throw new Error(
            `${params.url}: the browser downloaded it instead of opening a page`,
          );
        }
        if (errorText) {
          throw new Error(`${params.url}: ${errorText}`);
        }
        if (method === "Page.navigate" && loaderId == null) {
          load.skip(); // Another place in the same page, such as a fragment: there is no load.
        }
      },
    );
    await Promise.all([load.happened, asked]);
    await this.evaluate("document.fonts.ready.then(() => true)");
  }

  /** The next event of a kind; `skip` ends the wait for it. */
  #next(method: string): {
    readonly happened: Promise<void>;
    readonly skip: () => void;
  } {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const timer = setTimeout(() => {
      stop();
      reject(new Error(`${method} did not happen in 30 seconds`));
    }, 30_000);
    const skip = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const stop = this.listen((event) => {
      if (event.method === method) {
        skip();
      }
    });
    return { happened: promise, skip };
  }

  /** The value of an expression in the page; a promise is awaited. */
  async evaluate<T = any>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.call("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails != null) {
      const { exception, text } = exceptionDetails;
      throw new Error(`In the page: ${exception?.description ?? text}`);
    }
    return result.value;
  }

  /** Waits until an expression is truthy and returns what it gave. */
  async until<T = any>(expression: string, timeoutMs = 10_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const value = await this.evaluate<T>(expression);
      if (value) {
        return value;
      }
      if (Date.now() > deadline) {
        throw new Error(`Not true in ${timeoutMs} ms: ${expression}`);
      }
      await delay(50);
    }
  }

  /** A real click in the middle of the first element the expression gives, scrolled into view first. */
  async click(elementExpression: string): Promise<void> {
    const { x, y } = await this.#point(elementExpression);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await this.call("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: type === "mouseMoved" ? "none" : "left",
        clickCount: type === "mouseMoved" ? 0 : 1,
      });
    }
  }

  /** A finger put down and lifted in the middle of the element, as `click` is for a mouse. */
  async tap(elementExpression: string): Promise<void> {
    const { x, y } = await this.#point(elementExpression);
    await this.call("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await this.call("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  }

  async hover(elementExpression: string): Promise<void> {
    const { x, y } = await this.#point(elementExpression);
    await this.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  }

  #point(elementExpression: string): Promise<{ x: number; y: number }> {
    return this.until(
      `(() => {
        const elem = ${elementExpression};
        if (elem == null) return null;
        elem.scrollIntoView({ block: "center", behavior: "instant" });
        const { left, top, width, height } = elem.getBoundingClientRect();
        return width > 0 ? { x: left + width / 2, y: top + height / 2 } : null;
      })()`,
    );
  }

  /** Presses a key that types nothing, such as `ArrowLeft`, and lets it go. */
  async pressNamed(key: NamedKey): Promise<void> {
    const common = { key, code: key, windowsVirtualKeyCode: namedKeys[key] };
    // `rawKeyDown` is a key down without a character: with one, the page would be typed into.
    for (const type of ["rawKeyDown", "keyUp"]) {
      await this.call("Input.dispatchKeyEvent", { ...common, type });
    }
  }

  /** Presses the key that types one character on a US keyboard, holds it for a while and lets it go. */
  async press(char: string, heldMs = 0): Promise<void> {
    const { code, keyCode, shift } = usKey(char);
    const modifiers = shift ? 8 : 0;
    const common = { code, windowsVirtualKeyCode: keyCode, modifiers };
    await this.call("Input.dispatchKeyEvent", {
      ...common,
      type: "keyDown",
      key: char,
      text: char,
      unmodifiedText: char,
    });
    await delay(heldMs);
    await this.call("Input.dispatchKeyEvent", {
      ...common,
      type: "keyUp",
      key: char,
    });
  }

  async screenshot({ full }: { readonly full: boolean }): Promise<Buffer> {
    const { data } = await this.call("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: full,
      ...(full ? { clip: await this.#fullClip() } : null),
    });
    return Buffer.from(data, "base64");
  }

  async #fullClip(): Promise<Json> {
    const { cssLayoutViewport, cssContentSize } = await this.call(
      "Page.getLayoutMetrics",
    );
    return {
      x: 0,
      y: 0,
      width: Math.max(
        cssLayoutViewport.clientWidth,
        Math.ceil(cssContentSize.width),
      ),
      height: Math.ceil(cssContentSize.height),
      scale: 1,
    };
  }

  async close(): Promise<void> {
    const { browserContextId } = this;
    await this.connection.call("Target.disposeBrowserContext", {
      browserContextId,
    });
  }
}

/** The keys that move, by the name and the code that browsers give them. */
const namedKeys = {
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
} as const;

export type NamedKey = keyof typeof namedKeys;

export type UsKey = {
  readonly code: string;
  readonly keyCode: number;
  readonly shift: boolean;
};

const punctuation: readonly (readonly [string, string, string, number])[] = [
  ["`", "~", "Backquote", 192],
  ["-", "_", "Minus", 189],
  ["=", "+", "Equal", 187],
  ["[", "{", "BracketLeft", 219],
  ["]", "}", "BracketRight", 221],
  ["\\", "|", "Backslash", 220],
  [";", ":", "Semicolon", 186],
  ["'", '"', "Quote", 222],
  [",", "<", "Comma", 188],
  [".", ">", "Period", 190],
  ["/", "?", "Slash", 191],
];

/** Which key of a US keyboard types a character. */
export function usKey(char: string): UsKey {
  if (/^[a-z]$/i.test(char)) {
    const upper = char.toUpperCase();
    return {
      code: `Key${upper}`,
      keyCode: upper.charCodeAt(0),
      shift: char === upper,
    };
  }
  if (char === " ") {
    return { code: "Space", keyCode: 32, shift: false };
  }
  const digit = "0123456789".indexOf(char);
  const symbol = ")!@#$%^&*(".indexOf(char);
  if (char.length === 1 && Math.max(digit, symbol) >= 0) {
    const n = Math.max(digit, symbol);
    return { code: `Digit${n}`, keyCode: 48 + n, shift: digit < 0 };
  }
  for (const [plain, shifted, code, keyCode] of punctuation) {
    if (char === plain || char === shifted) {
      return { code, keyCode, shift: char === shifted };
    }
  }
  throw new Error(`No key of a US keyboard types ${JSON.stringify(char)}`);
}
