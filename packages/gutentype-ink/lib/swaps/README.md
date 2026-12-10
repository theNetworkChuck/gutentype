# Swaps

Each file here replaces one Keybr module in the built bundle, through `../../keybr-replacements.json`. Unit tests run
without them. A `.tsx`/`.ts` swap resolves its relative imports from the Keybr file's folder, so it imports everything by
package path; a `.less` swap resolves from here.
