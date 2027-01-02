import { test } from "node:test";
import { gutentypeProps, Pack } from "@gutentype/content";
import { FakeIntlProvider } from "@keybr/intl";
import { PageDataContext } from "@keybr/pages-shared";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render, within } from "@testing-library/react";
import { MemoryRouter, type NavigateFunction, useNavigate } from "react-router";
import {
  deepEqual,
  equal,
  isFalse,
  isNotNull,
  isNull,
  isTrue,
} from "rich-assert";
import { GutentypeFooter, GutentypeNav } from "./index.ts";
import { TestProviders } from "./providers.test-helper.tsx";

test("the nav has Learn, Read and the Keybr pages that stay; never multiplayer or high scores", () => {
  const r = render(
    <TestProviders>
      <GutentypeNav currentPath="/" />
    </TestProviders>,
  );
  for (const name of [
    "Learn",
    "Read",
    "Profile",
    "Typing Test",
    "Layouts",
    "Help",
    "Sign in",
  ]) {
    isNotNull(r.queryByRole("link", { name }), name);
  }
  // Read comes first, and the wordmark is the way home.
  deepEqual(
    [...r.container.querySelectorAll(".gt-nav a")]
      .slice(0, 4)
      .map((a) => [a.textContent, a.getAttribute("href")]),
    [
      ["Read", "/read"],
      ["Learn", "/learn"],
      ["Bible in a Year", "/year"],
      ["Leaderboard", "/leaderboard"],
    ],
  );
  equal(
    r
      .getByRole("link", { name: "Gutentype by NetworkChuck" })
      .getAttribute("href"),
    "/",
  );
  isNull(r.queryByText(/multiplayer/i));
  isNull(r.queryByText(/high scores/i));
  r.unmount();
});

test("the bar folds into the Menu wherever its links do not fit", ({
  mock,
}) => {
  let resize: ResizeObserverCallback = () => {};
  const resized = () => {
    act(() => {
      resize([], {} as any);
    });
  };
  // As in chrome.less: only a folded bar shows the Menu button.
  const style = document.createElement("style");
  style.textContent =
    ".gt-menu-btn { display: none } .gt-mast[data-fold] .gt-menu-btn { display: inline-flex }";
  document.head.append(style);
  mock.property(
    globalThis,
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  let room = 700;
  let links = 750;
  const bar = () => document.querySelector(".gt-mast")!;
  // A folded bar shows no links: it has to be opened to be measured.
  const unlessFolded = (value: number) =>
    bar().hasAttribute("data-fold") ? 0 : value;
  mock.getter(Element.prototype, "clientWidth", () => unlessFolded(room));
  mock.getter(Element.prototype, "scrollWidth", () =>
    unlessFolded(Math.max(links, room)),
  );

  const r = render(
    <TestProviders>
      <GutentypeNav currentPath="/" />
    </TestProviders>,
  );
  isTrue(bar().hasAttribute("data-fold"));

  room = 750;
  resized();
  isFalse(bar().hasAttribute("data-fold"));

  room = 749;
  resized();
  isTrue(bar().hasAttribute("data-fold"));

  // The menu has everything the bar had.
  fireEvent.click(r.getByRole("button", { name: "Menu" }));
  isTrue(bar().hasAttribute("data-fold"));
  const menu = within(document.getElementById("gt-drawer")!);
  for (const name of [
    "Learn",
    "Read",
    "Leaderboard",
    "Typing Test",
    "Layouts",
    "Profile",
    "Help",
    "Sign in",
  ]) {
    isNotNull(menu.queryByRole("link", { name }), name);
  }

  // Still folded at another width: the menu stays open.
  room = 700;
  resized();
  isNotNull(document.getElementById("gt-drawer"));

  // Wide enough for the links, the menu closes, and narrow again it is still closed.
  links = 500;
  resized();
  isFalse(bar().hasAttribute("data-fold"));
  isNull(document.getElementById("gt-drawer"));
  links = 750;
  resized();
  isTrue(bar().hasAttribute("data-fold"));
  isNull(document.getElementById("gt-drawer"));
  equal(
    document.querySelector(".gt-menu-btn")!.getAttribute("aria-expanded"),
    "false",
  );
  r.unmount();
  style.remove();
});

test("going back and forward never opens the Menu", () => {
  let navigate: NavigateFunction = () => {};
  const Browser = () => {
    navigate = useNavigate();
    return null;
  };
  const r = render(
    <TestProviders>
      <GutentypeNav currentPath="/" />
      <Browser />
    </TestProviders>,
  );
  const go = (delta: number) => {
    act(() => {
      void navigate(delta);
    });
  };
  const button = r.getByRole("button", { name: "Menu" });
  const drawer = () => document.getElementById("gt-drawer");
  const isOpen = (value: boolean) => {
    equal(drawer() != null, value);
    equal(button.getAttribute("aria-expanded"), String(value));
  };

  // Open it on one page, leave that page, and come back to it.
  act(() => {
    void navigate("/read");
  });
  fireEvent.click(button);
  isOpen(true);
  go(-1);
  isOpen(false);
  go(1);
  isOpen(false);

  // Leave the site with it open, and come back to the page as the browser kept it.
  fireEvent.click(button);
  isOpen(true);
  fireEvent(window, new window.Event("pageshow"));
  isOpen(false);

  // The button still opens it and closes it, and so do Escape and a link in it.
  fireEvent.click(button);
  isOpen(true);
  fireEvent.click(button);
  isOpen(false);
  fireEvent.click(button);
  isOpen(true);
  fireEvent.keyDown(document.body, { key: "Escape" });
  isOpen(false);
  equal(document.activeElement, button);
  fireEvent.click(button);
  fireEvent.click(within(drawer()!).getByRole("link", { name: "Help" }));
  isOpen(false);
  go(-1);
  isOpen(false);
  r.unmount();
});

test("the current page is marked with a word-level shape, not color alone", () => {
  const r = render(
    <TestProviders path="/read">
      <GutentypeNav currentPath="/read" />
    </TestProviders>,
  );
  equal(
    r.getByRole("link", { name: "Read" }).getAttribute("aria-current"),
    "page",
  );
  equal(
    r.getByRole("link", { name: "Learn" }).getAttribute("aria-current"),
    null,
  );
  r.unmount();
});

test("the footer carries the translation label and Source, Privacy, Translations, Donate", () => {
  const r = render(
    <TestProviders>
      <GutentypeFooter />
    </TestProviders>,
  );
  isNotNull(r.queryByText("Berean Standard Bible (BSB)"));
  equal(
    r.getByRole("link", { name: "Privacy" }).getAttribute("href"),
    "/privacy",
  );
  equal(
    r.getByRole("link", { name: "Translations" }).getAttribute("href"),
    "/translations",
  );
  equal(
    r.getByRole("link", { name: "Donate" }).getAttribute("href"),
    "/donate",
  );
  equal(
    r
      .getByRole("link", { name: "Source" })
      .getAttribute("href")
      ?.startsWith("https://github.com/theNetworkChuck/gutentype"),
    true,
  );
  r.unmount();
});

test("the footer names the active translation", () => {
  const r = render(
    <TestProviders settings={new Settings().set(gutentypeProps.pack, Pack.KJV)}>
      <GutentypeFooter />
    </TestProviders>,
  );
  isNotNull(r.queryByText(`${Pack.KJV.info.label} (${Pack.KJV.info.short})`));
  r.unmount();
});

test("the footer still renders where no settings exist yet (Keybr's own Template test)", () => {
  const r = render(
    <PageDataContext.Provider
      value={{
        base: "/",
        locale: "en",
        user: null,
        publicUser: { id: null, name: "name", imageUrl: null },
        settings: null,
      }}
    >
      <FakeIntlProvider>
        <MemoryRouter>
          <GutentypeFooter />
        </MemoryRouter>
      </FakeIntlProvider>
    </PageDataContext.Provider>,
  );
  isNotNull(r.queryByText("Berean Standard Bible (BSB)"));
  r.unmount();
});
