/*
 * The test loader knows nothing of webpack's module swaps, so a Keybr screen in a test is Keybr's own. Import this
 * module before the screens, which are then imported with `await import()`, to have the pages package's swaps in place,
 * from the same list the build reads.
 */
import { registerHooks } from "node:module";
import swaps from "../../gutentype-pages/keybr-replacements.json" with { type: "json" };

const root = new URL("../../../", import.meta.url);
const targets = new Map(
  Object.entries(swaps).map(([from, to]) => [
    new URL(from, root).href,
    new URL(to, root).href,
  ]),
);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    const target = targets.get(resolved.url);
    return target != null ? { ...resolved, url: target } : resolved;
  },
});
