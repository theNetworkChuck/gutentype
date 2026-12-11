import { type Flow } from "./flows.ts";

const intro = `# What a person can do on the site (ISC-93)

The list of every page and state of the site before the ink look, taken on commit \`d8bcb09a\`. After the redesign each of
them still works, apart from the ones marked as leaving on purpose. This page is written by
\`flows.ts --write-list\` from \`lib/flows.ts\`; change that file, not this one.

Each entry's capture is \`<entry>-1440.png\` and \`<entry>-390.png\` in the folder given to \`--out\`. Captures are not tracked.

## Running it

A production build and server, as in \`TYPING-SPEED.md\`, then, from the repo root with Node 26 first on \`PATH\`:

\`\`\`sh
bun packages/gutentype-tools/flows.ts --chrome <binary> --out <a folder outside the repo>
\`\`\`

It visits every entry at both widths, checks what the entry's "Proof" says, takes the picture, prints \`PASS\` or \`FAIL\`, and
exits 1 when anything failed. A picture is taken even when the check failed. \`--only <entry>\` runs one entry. An entry
that cannot be set up fails by itself, and the rest still run; one asked for by name that cannot run at all stops the run
before it starts.

- After the redesign, add \`--after\`: it leaves out the entries that leave on purpose.
- The signed-in entry is left out unless you add \`--sign-in\`, with the server's \`DATABASE_*\` and \`COOKIE_*\` settings in the environment. It puts
  a sign-in link for \`someone@example.com\` in that database; use a scratch one. No email is sent.
- Where the redesign changes an element a step looks for, change the step in \`lib/flows.ts\` and say so; what the entry proves
  stays. The steps lean on the \`data-gt\` hooks, on the words on the page, on button titles, and on Keybr's typing area
  (a hidden \`textarea\` with a \`div[dir]\` of letters beside it).

## The seeded browser

Every entry that is not marked "new browser" starts with the same history, written into the page's own IndexedDB by
\`lib/seed.ts\` before the app opens:

- Read, in the BSB: the whole of John 1 (a finished chapter), John 5:1-2 (a chapter in progress, with the omitted 5:4 still
  ahead), and the whole of 3 John (a finished book).
- Learn: thirty lessons over ten days, getting faster. Six letters are learned, the seventh is being learned, the rest are locked.
  Profile has something in every chart.

To get the same state by hand, open the site **in a new browser profile, signed out**, paste this function's result into the
console, and reload. In a browser that already has typed verses or lessons it writes nothing and says so, because the seed
would replace some of the verses and mix its lessons into the person's own; \`seedExpression(seed, { overHistory: true })\` is
for a browser whose history may go. \`bun -e\` prints it with:

\`\`\`sh
bun -e 'import { makeSeed, seedExpression } from "./packages/gutentype-tools/lib/seed.ts"; console.log(seedExpression(makeSeed(Date.now())))'
\`\`\`

## The list
`;

/** `docs/FLOWS.md`: the list of flows as a page to read. */
export function flowsPage(flows: readonly Flow[]): string {
  return [
    intro,
    ...flows.map(
      ({ id, address, reach, can, proof, broken, leaves, fresh, signsIn }) => {
        const marks = [
          fresh && "new browser",
          signsIn && "signed in",
          leaves && "leaves on purpose",
        ].filter(Boolean);
        return [
          `### ${id}${marks.length > 0 ? ` (${marks.join(", ")})` : ""}`,
          "",
          `- **Address:** \`${address}\``,
          `- **Reached by:** ${reach}`,
          `- **A person can:** ${can}`,
          `- **Proof:** ${proof}`,
          ...(broken == null
            ? []
            : [`- **Broken before the redesign:** ${broken}`]),
          `- **Capture:** \`${id}-1440.png\`, \`${id}-390.png\``,
          "",
        ].join("\n");
      },
    ),
  ].join("\n");
}
