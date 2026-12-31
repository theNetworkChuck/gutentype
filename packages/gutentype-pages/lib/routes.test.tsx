/*
 * gutentypeRoutes(Template, Title): Read routes, /translations (ISC-27, ISC-28), /privacy, /donate (ISC-62), and
 * Keybr's switched-off pages answered by a not-found page in the browser (ISC-50, browser side).
 */
import { test } from "node:test";
import {
  activePack,
  donateCopy,
  type DrillAddress,
  drillPath,
  Pack,
  parseDrillAddress,
  translationLabel,
} from "@gutentype/content";
import { type PageInfo } from "@keybr/pages-shared";
import { useSettings } from "@keybr/settings";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { deepEqual, equal, isNotNull, isNull, isTrue } from "rich-assert";
import { gutentypeRoutes } from "./index.ts";
import { TestProviders } from "./providers.test-helper.tsx";

function Template({ children }: { path: string; children: ReactNode }) {
  return <div data-testid="template">{children}</div>;
}

const titles: string[] = [];
function Title({ page }: { page: PageInfo }) {
  titles.push(String(page.title.defaultMessage));
  return null;
}

function PackProbe() {
  const { settings } = useSettings();
  return <output>{`active ${activePack(settings).id}`}</output>;
}

function renderAt(path: string) {
  return render(
    <TestProviders path={path}>
      <Routes>
        {gutentypeRoutes(Template, Title)}
        <Route path="/multiplayer" element={<p>Keybr multiplayer</p>} />
        <Route path="/high-scores" element={<p>Keybr high scores</p>} />
        <Route path="/privacy-policy" element={<p>Keybr privacy policy</p>} />
        <Route path="*" element={<p>Keybr fallback</p>} />
      </Routes>
      <PackProbe />
    </TestProviders>,
  );
}

test("Keybr's switched-off pages render Gutentype's not-found page", () => {
  for (const path of ["/multiplayer", "/high-scores", "/privacy-policy"]) {
    const r = renderAt(path);
    isNotNull(r.queryByText("Page not found."), path);
    isNull(r.queryByText(/^Keybr/), path);
    r.unmount();
  }
});

test("Learn and the Read routes render inside the Template", () => {
  for (const path of [
    "/learn",
    "/read",
    "/read/john",
    "/read/john/1",
    "/share",
  ]) {
    const r = renderAt(path);
    isNotNull(r.queryByTestId("template"), path);
    isNull(r.queryByText("Keybr fallback"), path);
    r.unmount();
  }
});

test("the score page and the drill page have addresses of their own under Learn", async () => {
  for (const [path, part, title] of [
    ["/learn/score", "learn-score", "Why your score moved"],
    ["/learn/drill?kind=spot&spot=word%3Ahim", "learn-drill", "Drill"],
  ]) {
    titles.length = 0;
    const r = renderAt(path);
    await waitFor(() =>
      isNotNull(r.container.querySelector(`[data-gt="${part}"]`)),
    );
    isTrue(titles.includes(title), path);
    isNull(r.queryByText("Page not found."), path);
    equal(
      r.getByRole("link", { name: "Back to Learn" }).getAttribute("href"),
      "/learn",
    );
    r.unmount();
  }
});

test("a drill's address says what it is of, and one that names no drill is none", () => {
  const verse = { pack: "bsb", book: "acts", chapter: 13, verse: 33 };
  const addresses: DrillAddress[] = [
    { kind: "words", pack: "kjv", book: "acts", chapter: 13 },
    { kind: "spot", spot: "symbol:," },
    { kind: "spot", spot: "word:lord’s" },
    { kind: "clean", ...verse },
    { kind: "fast", ...verse },
  ];
  for (const address of addresses) {
    const { pathname, searchParams } = new URL(
      drillPath(address),
      "https://example.com",
    );
    equal(pathname, "/learn/drill");
    deepEqual(parseDrillAddress(searchParams), address);
  }
  for (const query of [
    "",
    "kind=spot",
    "kind=words&pack=bsb&book=acts",
    "kind=clean&pack=bsb&book=acts&chapter=13",
    "kind=clean&pack=bsb&book=acts&chapter=13&verse=0",
    "kind=fast&pack=bsb&book=acts&chapter=1e1&verse=2",
    "kind=other&pack=bsb&book=acts&chapter=13&verse=2",
  ]) {
    isNull(parseDrillAddress(new URLSearchParams(query)), query);
  }
});

test("Learn's old address goes to Learn, and keeps the language", () => {
  const Address = () => {
    const { pathname, search } = useLocation();
    return <output>{pathname + search}</output>;
  };
  for (const base of ["/", "/de"]) {
    const old = `${base}/index?a=1`.replace("//", "/");
    const r = render(
      <MemoryRouter basename={base} initialEntries={[old]}>
        <Routes>
          {gutentypeRoutes(
            ({ path }) => (
              <p>{path}</p>
            ),
            Title,
          )}
          <Route path="*" element={<p>Keybr fallback</p>} />
        </Routes>
        <Address />
      </MemoryRouter>,
    );
    isNotNull(r.queryByText("/learn"), old);
    equal(r.getByRole("status").textContent, "/learn?a=1");
    r.unmount();
  }
});

test("/translations lists every pack with its license and source, and switches the pack", () => {
  const r = renderAt("/translations");
  for (const pack of Pack.ALL) {
    isNotNull(r.queryByText(translationLabel(pack)));
    isNotNull(r.queryByText(pack.info.license));
    const source = r.getByRole("link", { name: pack.info.sourceUrl });
    equal(source.getAttribute("href"), pack.info.sourceUrl);
  }
  isNotNull(r.queryByText("active bsb"));
  isNotNull(r.queryByText("In use"));
  fireEvent.click(r.getByRole("button", { name: /Use the King James/ }));
  isNotNull(r.queryByText("active kjv"));
  r.unmount();
});

test("/privacy shows the privacy copy", () => {
  const r = renderAt("/privacy");
  isNotNull(r.queryByRole("heading", { name: "Privacy" }));
  isNotNull(r.queryByRole("heading", { name: "Children" }));
  r.unmount();
});

test("/donate says what is true now and never mentions a surplus", () => {
  const r = renderAt("/donate");
  isNotNull(r.queryByRole("heading", { name: "Donate" }));
  isNotNull(r.queryByText("Donations are not open yet."));
  equal(r.queryAllByText(donateCopy.paragraphs[0]).length, 1);
  isTrue(!/surplus|ministr/i.test(r.container.textContent ?? ""));
  r.unmount();
});

test("each Gutentype page sets its title", () => {
  titles.length = 0;
  renderAt("/translations").unmount();
  isTrue(titles.includes("Translations"));
});
