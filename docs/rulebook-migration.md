# Rulebook Compliance Audit and Migration Plan

Audited 2026-08-09 against rules 1-11 of the Obsidian Plugin UI Rulebook (cold read of the code first, then reconciled with rulebook section 12 and this repo's docs/ui-inventory.md). Reference implementation for shared idioms: `obsidian-ui-kit-demo` (`src/notify.ts`, `src/modals.ts`, token block on `.ukd-root` in its `styles.css`). No code was changed as part of this audit.

## Violation summary by rule

| Rule | Violations | Notes |
| --- | --- | --- |
| 1. Colors/variables | 10 | 9 color literals in styles.css (`#4F81BD` x3 at 110/118/126, `#404040` 187, `white` 188, `#000` 191, `#ccc` 197, `#505050` 207, `#555` 211, plus `rgba(0,0,0,0.3)` shadow at 71); 1 inline TS style (`settings.ts:432` `inputEl.style.width`) |
| 2. Tokens | 1 structural | No token/container adoption anywhere; all spacing/type is literal px/em (blocked on kit landing, see item 8) |
| 3. Naming/core DOM | 2 (+2 adjacent) | Toggle button manually inserted into core `.view-actions` (`main.ts:211,279`) instead of `view.addAction()`; KB Preview injects into core `.markdown-preview-sizer` (needs a recorded exemption, see rulebook feedback). Adjacent: three unrelated prefixes (`kb-preview-`, `docx-preview-`, `kb-converter-`); bare third-party `.docx-wrapper` restyled globally with `!important` (styles.css:60-72) |
| 4. Settings tabs | 4 | No standard block (no debug toggle, no reset-to-defaults behind danger confirm); 6 headings and 20+ controls with no `<details>` sectioning (over the rule 4 threshold); no danger zone; `.kb-converter-settings` class never applied so its CSS is dead (styles.css:4, no addClass in settings.ts). Also undocumented data.json caveat: this repo is symlinked into Vault-Ahead and Vault-Test, which share one data.json |
| 5. Panels | 0 (+1 adjacent) | DocxView is vanilla DOM. Adjacent: toolbar buttons are hand-styled (`docx-preview-btn`, px font-size) instead of native button + `mod-cta` idiom |
| 6. Feedback | 3 | 15 bare `new Notice()` calls in main.ts (70, 571, 662, 669, 723, 787, 792, 796, 816, 844, 857, 884, 977, 1002, 1054); no `notifyProgress` for export/import/image loops; error notices use default duration except one hand-rolled 8000ms (main.ts:571) |
| 7. Destructive confirm | 1 (+1 adjacent) | `deleteSourceAfterConversion` performs `vault.delete` with no confirmation (`main.ts:878`), the exact pattern rule 7 bans. Adjacent: `clear-log` command wipes the log without confirm (`main.ts:69`) |
| 8. Icons | 0 | All icons are Lucide via `setIcon` |
| 9. Accessibility | 2 | Zero `:focus-visible` styles in styles.css; toggle active state is color-only (styles.css:83-89; aria-label changes but nothing visual besides color). Rule 9 itself names this plugin as the wart |
| 10. Style Settings | 0 | No `@settings` block |
| 11. Shared kit | 1 | Local `ConfirmModal` (`main.ts:1188-1225`) duplicates the kit's; no notify/modals reuse (overlaps rules 6/7) |

## Status

All ten checklist items were implemented on branch `fix/rulebook-compliance` (2026-08-09). The audit sections below are kept as the record of what was found and why each change was made. Two things remain open and are not code changes in this repo: the shared kit still lives in the demo rather than obsidian-core-utilities, so `src/notify.ts` and `src/modals.ts` are verbatim copies that should become imports when the kit lands (item 8); and the rulebook questions at the end of this document need decisions from the rulebook owner, in particular whether KB Preview gets a recorded core-DOM-injection exemption.

## Migration checklist (highest leverage first)

1. **Adopt the notify wrapper and progress reporting** (rules 6, 11) - copy `notify.ts` from the demo verbatim, migrate all 15 bare `new Notice()` sites to `notify(message, kind)` so errors get the glyph prefix and 8s linger, and wrap export/import/convert in `notifyProgress` (single Notice updated in place; the image-save loop in `saveConversionResult` is the main beneficiary). Files: new `src/notify.ts`, `src/main.ts`. Size: **M**
2. **Settings tab overhaul to the rule 4 contract** (rules 4, 1) - add the standard block (debug logging toggle wired to a new level gate in `logger.ts`; reset-to-defaults behind a danger confirm) and a bordered danger zone at the bottom; move "Delete source after conversion" into it; convert sectioning to native `<details>` (the tab is well past the size threshold) and fix the h3/h4 inconsistency plus the three headingless toggles; actually apply `kb-converter-settings` to the container so the orphaned CSS fires; replace `inputEl.style.width` (settings.ts:432) with a class. Files: `src/settings.ts`, `src/utils/logger.ts`, `styles.css`. Size: **L**
3. **Single-source the brand colors** (rule 1, section 12 directive) - at injection time, set container-scoped custom properties (e.g. `--kbc-brand-heading`, `--kbc-table-header-bg`) on `.kb-preview-before`/`.kb-preview-after` from `COMPANY_STYLES`, which rule 1 permits as genuinely dynamic values; styles.css then references only those properties, killing all 9 color literals including the manual `.theme-dark` table patch (207-211), whose job moves to variables. The DOCX-side brand identity in `company-styles.ts` stays untouched. Files: `styles.css`, `src/main.ts` (or the generator that emits the containers), `src/generators/company-styles.ts` (export only). Size: **M**
4. **Confirm the delete-source path and converge on kit modals** (rules 7, 11) - route the post-import source deletion through ConfirmModal ("Delete original DOCX?" with red CTA), and replace the local `ConfirmModal` with the demo's `src/modals.ts` copy so the plugin is kit-shaped when core-utilities lands. Consider a confirm on `clear-log` while there. Files: `src/main.ts`, new `src/modals.ts`. Size: **S**
5. **Focus-visible and non-color-only toggle state** (rule 9) - add the kit default `outline: 2px solid var(--interactive-accent); outline-offset: 1px` on `:focus-visible` for the header toggle, DocxView toolbar buttons, and preview links; pair the toggle's active color with a visible non-color cue (swap `file-text` to a filled/badged variant via `setIcon`, or a small "KB" text badge). Files: `styles.css`, `src/main.ts`. Size: **S**
6. **Use `view.addAction()` for the header toggle** (rule 3) - replaces the manual `createEl` + `insertBefore` into core-owned `.view-actions` (`main.ts:211-279`) with the sanctioned API; keeps the same icon/aria/toggle logic and removes one core-DOM injection instance outright. Files: `src/main.ts`. Size: **S**
7. **Prefix consolidation and third-party scoping** (rules 3, 1) - standardize on one prefix (suggest `kbc-`); rename `docx-preview-*` chrome classes so they cannot shadow the docx-preview library's own names, and scope the `.docx-wrapper` overrides under the view container (`.kbc-docx-view .docx-wrapper`) instead of bare global selectors. Keep `kb-preview-hidden`/`is-active` nested under prefixed parents per rule 3. Files: `styles.css`, `src/views/docx-view.ts`, `src/main.ts`, `src/generators/html-section-generator.ts`. Size: **M**
8. **Token adoption when the kit lands** (rule 2) - put the kit container class on the three owned surfaces (DocxView content, settings container, the injected preview containers; modals carry it themselves), then map the literal px spacing (8/16/24px), `border-radius: 4px`, and `font-size: 13px` onto the token scale. Blocked on the shared kit reaching core-utilities; until then copy the demo's token block pattern (`.ukd-root` style, properties on the container, never `:root`). Files: `styles.css`, `src/views/docx-view.ts`, `src/settings.ts`, `src/main.ts`. Size: **M**
9. **Align DocxView's inline error with the kit inline-error idiom** (rule 6) - `docx-preview-error` is already the right role split (persistent operation error that must not vanish with a toast); restyle it to the kit's error-tinted icon + message box rather than italic text. Files: `styles.css`, `src/views/docx-view.ts`. Size: **S**
10. **Document the shared-data.json caveat** (rule 4) - README note that this repo is symlinked into multiple vaults (Vault-Ahead, Vault-Test) and therefore shares one data.json across them. Files: `README.md`. Size: **S**

## Reconciliation with prior documents

Confirmed by both the cold audit and the documents: dead `.kb-converter-settings` class, inline width style at settings.ts:432, bare-Notice-only feedback with no progress reporting, unconfirmed delete-source path, missing focus styles, hardcoded brand/table colors with partial dark-mode patch, settings sectioning inconsistency, color-only toggle state (rule 9 cites this plugin by name).

Caught by the documents, missed by my cold pass: `calloutStyles`/`codeBlockStyle`/`tableStyle` exist in settings with no UI at all (data.json-only editing); worth folding into item 2 or explicitly deciding they stay hidden.

Stale or wrong in the documents:

- Section 12 says "the five hardcoded `#4F81BD` occurrences": styles.css has three (110/118/126). The other two live in `company-styles.ts`, which the same sentence declares out of scope, so the count double-dips.
- ui-inventory.md frames the DocxView inline error div as a wart ("two different idioms for the same category of failure"). Under rule 6's role split it is the Notices that are wrong; the inline box is the contract-correct idiom for a persistent render failure and just needs restyling (item 9).

## Where the rulebook itself seems wrong for this plugin

- **Rule 1's allowed-variable list omits `--link-color`** (and the `--link-*` family generally), which is a standard Obsidian variable this plugin legitimately uses (styles.css:164,174). Either add the family or name the sanctioned substitute (`--text-accent`).
- **No shadow guidance**: the paper-page `box-shadow: rgba(0,0,0,0.3)` (styles.css:71) is banned by the zero-hardcoded-colors rule, but the allowed families include no `--shadow-*`. Obsidian ships shadow variables; the rulebook should permit them or state the alternative.
- **Rule 3's core-DOM injection ban has no recorded exemption for KB Preview**, yet the feature is DOM injection into the reading view by design (`.markdown-preview-sizer` containers, hidden-class toggling, MutationObserver re-injection). workspace-navigator's tab indicator got a named exemption; kb-converter needs the same treatment (or a decision to rebuild on a markdown post-processor, which is a feature redesign, not a styling migration). The inventory's "Constraints for the rulebook" section raised exactly this and section 12 did not answer it.
- **Third-party embedded renderers are unaddressed**: the rules govern plugin-owned classes and Obsidian utility classes, but say nothing about restyling an embedded library's DOM (docx-preview's `.docx-wrapper`), which this plugin must do. Suggested rule: third-party class overrides are allowed only as descendants of a plugin-prefixed container, never bare global selectors (item 7 implements that shape).
- **Section 12's occurrence count for the brand color is off by two** (see reconciliation), a bookkeeping bug worth fixing so the migration note matches reality.

## Provenance

Audit performed in the kb-converter working session of 2026-08-09 on branch `fix/code-evaluation-fixes` (code unchanged since commit b7e1a39; docs commits b5561ee/91dd625 on top). Phase 1 was a cold read of rules 1-11 and the full source; phase 2 reconciled section 12 and docs/ui-inventory.md; this plan is phase 3.
