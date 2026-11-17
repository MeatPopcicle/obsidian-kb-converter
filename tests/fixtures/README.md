# Test fixtures

Input notes for driving the plugin by hand in a running Obsidian. Not a test suite: there is none. Copy a fixture into a scratch folder of the test vault, exercise it, then delete the copy.

## KBC live check.md

Written 2026-10-15 for the live UI run recorded in [[ui-inventory]] sections 8.11 to 8.13 and 11. It carries a complete `kb_export` frontmatter block (every field type the preview renders, including `purpose.details` labeled groups and a three-row revision history), an H1 with two preamble paragraphs under it, body H2 sections that the preview must skip, a callout, a code block, a table, and thirteen numbered filler paragraphs. The filler is the point: the note has to be long enough that the reading view virtualizes it, so the injected overlay scrolls out of the rendered range and back and the MutationObserver re-injection path is exercised.

Still wanted for one outstanding check: the painted confirmation that the preamble hider fixed in 8.11 really hides the two paragraphs starting "This paragraph sits between the title", which has so far only been verified by computed style and a replica DOM, never seen rendered.

This file has frontmatter, against the rule for documents in this tree. The frontmatter is the test input, so it cannot be dropped; the exception stops here and does not extend to anything under `docs/`.
