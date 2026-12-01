# UI Inventory: kb-converter

## 0. Header

- **Project**: obsidian-kb-converter (display name `.KB Converter`, manifest id `kb-converter`)
- **Repo path**: `/home/gauol/Scratch/obsidian/obsidian-kb-converter`
- **Branch**: `fix/rulebook-compliance`. This matters: the branch is NOT merged to main, and everything below describes the branch, not what a vault running main would show.
- **Commit**: 87f65ea (2026-08-13), working tree clean
- **Doc date**: 2026-09-19, amended 2026-10-15 (the live run: sections 8.11 to 8.13 and part of section 11) and 2026-11-25 (the settings page rebuilt to rule 4's tile grammar, the Nerd Font icon switch, and section 8.14). The header fields above describe the 2026-09-19 state and were not rewritten; the sections carry their own dates.
- **Supersedes**: the previous version of this file, generated 2026-08-09 from commit b5561ee, which described the pre-migration code and framed since-fixed issues as live violations. It was rewritten rather than edited because almost every specific in it (class names, color literals, feedback idioms, settings structure) is now wrong. See [[rulebook-migration]] for the audit that drove the change and for the per-item reasoning.

### Confidence legend

Every visual claim below carries one of these labels:

- **[VERIFIED-LIVE]**: seen or measured running in Obsidian, with the method stated.
- **[TYPECHECKED]**: written and compiles, never rendered.
- **[NEVER-RUN]**: never executed in Obsidian at all.

**Read this before trusting anything below: there is not a single [VERIFIED-LIVE] claim in this document.** No part of commit 87f65ea has ever been rendered inside Obsidian by the session that wrote it. The build passes and a headless harness exercises a good deal of the logic, but rendering, layout, and interaction are unconfirmed. Section 11 states exactly what was checked and how.

## 1. Surfaces and components

**Settings tab** ([TYPECHECKED], never rendered; rebuilt 2026-11-25). `src/settings.ts`, `KBConverterSettingTab extends PluginSettingTab`. The native `Setting` API is gone: the page is built from the shared tile grammar of rule 4 ("The settings look"), whose controls are `src/settingsControls.ts` and whose styles are the `kbc-set` block at the end of `styles.css`, both copied verbatim from the kit seed in `obsidian-ui-kit-demo` 10672f3 with only the class prefix changed. This file says which settings exist and what they do, and nothing about how a control is drawn.

Structure: seven folding sections, each with a mono uppercase header, a hairline, and a computed summary of what it is set to while folded (never a count), over a two-column tile grid that drops to one column in a narrow pane through a container query. The sections are Export to DOCX, KB Preview, Import: images, Import: source callout, Import: templates, DOCX styling, and Appearance; the old single Import section is split in three, and Advanced is gone. Fold state lives in `settingsFolds`, so it survives a rebuild, and a section absent from that record is open: a tab that has never been folded opens with all seven open (user ruling 2026-11-24). Nothing on the page calls `display()` on a change, so no change costs keyboard focus or scroll position; dependent settings dim in place instead, with no bar and no indent.

Three live lines are computed from the plugin's own functions rather than restated in the settings code, so they cannot drift from what a conversion does: the extracted-image path and the image link (`computeAssetsFolder`, `formatImageLink`) and the source callout that will be written (`createSourceCallout`), each for one example document. One fault is marked red, a custom output folder with an empty path, which exports beside the note in silence (`main.ts:813`); nothing else on the page is red for a fault.

**Path suggestions** (2026-11-30, rule 4). Every field that takes a vault folder or file offers the vault's own paths as you type, through `src/pathSuggest.ts` and `src/pathMatch.ts`, copied verbatim from the kit (`obsidian-ui-kit-demo` 011c4f4). Four fields: the custom output path, the custom assets path and the template folder suggest folders, and the three template filenames suggest markdown files limited to the template folder, filling the basename alone because that is what the setting stores (`TemplateNameSuggest` in `src/settings.ts`). The assets folder name is not one of them: it names a subfolder beside the note and is not a vault path. Picking a suggestion fires `input` and `change`, which is what the tile controls commit on, so a pick saves exactly as typing and leaving the field does.

Verification of the suggestions: the matcher was run directly against realistic vault paths (`matchPaths` bundled and called from node: "000" returns the four paths under `000 Workings`, "ams doc" returns only the AMS documentation folder, an empty query lists the vault's top level). The popover itself has NOT been seen. Driving it over CDP failed for a reason that is not a defect: the Settings window reports `visibilityState: "hidden"` while scripted, a synthetic `focus()` on an input there does not become `document.activeElement`, and Obsidian's `AbstractInputSuggest` only opens while the input holds focus. That all eight text inputs render proves each suggest constructor ran without throwing, and nothing more. The popover wants an eye on a drawn window.

Below the sections, a plain Danger header over two always-visible red-edged strips: "Delete the source DOCX after converting it to Markdown" (an armed setting, so the strip carries the switch and its sentence on the left and no red control) and a strip pairing Debug logging with the Reset to defaults button. This replaces the bordered `div.kbc-danger-zone` box the page used until 2026-11-25. The log file path sits under them as a muted mono line with a copy button, beside the switch that decides what goes into it, because it is a fact and not a setting. There is no plugin-name heading: Obsidian renders the manifest name as the tab title. No member named `icon` may be added to the tab class; Obsidian reads that name itself and the tab silently disappears.

**Appearance > Icons** ([TYPECHECKED]). One switch, `nerdFontIcons`, on by default, with `src/icon.ts` (copied from the same seed) and the plugin's own `src/glyphs.ts` behind it. Each icon is a Nerd Font glyph, with Obsidian's own icon as the fallback when the switch is off and a short text label when no Lucide name in its list resolves. Six sites, which is all of them: the DOCX view's Convert and Open buttons, that view's inline error box, the KB Preview toggle in the reading view header (two states), and the Export and Convert entries in a file's context menu. Notice icons are not included; they arrive with the shared notify module, which this plugin has deliberately not touched while workspace-navigator's rule 6 version becomes the shared source. Turning the switch over redraws the icons already on screen in place (`refreshIcons`) rather than rebuilding any view. The context-menu case reaches for the menu item's icon element, which is not public API, and falls back to the Obsidian icon when that element is not there.

**DOCX file view** ([NEVER-RUN]). `src/views/docx-view.ts`, `DocxView extends FileView`, registered for the `docx` extension via `registerExtensions(['docx'], DOCX_VIEW_TYPE)` in `src/main.ts`, so it opens on clicking a `.docx` in the vault. There is no command or ribbon entry for it. Layout: a flex column whose top toolbar (`kbc-docx-toolbar`) holds two native buttons, "Convert to Markdown" (`mod-cta`) and "Open in External App", above a scrolling container hosting the third-party docx-preview library's rendered output. Render failures produce a persistent inline error box rather than a toast.

**KB Preview reading-mode overlay** ([NEVER-RUN]). Logic in `src/main.ts` (`addKBPreviewToggle`, `applyKBPreviewState`, `injectKBPreviewDirectly`, `performInjection`, `hidePreamble`, `setupScrollPersistence`), markup from `src/generators/html-section-generator.ts`. Injects two divs into the note's rendered reading view, before and after the body, built from the `kb_export` frontmatter: an H1 title, section headings, paragraphs, labeled groups, bullet lists, and a revision-history table. The note's own H1 and any preamble between it and the first heading are hidden rather than removed. Sections already present in the body as H2 headings are skipped so nothing is duplicated.

**View header action button** ([NEVER-RUN]). Created with `view.addAction('file-text', 'Toggle KB Preview', ...)` and tagged `kbc-preview-toggle`. Appears only on notes whose frontmatter contains `kb_export`. State is carried by three channels at once: icon (`file-text` when off, `file-check` when on), `aria-pressed`, and accent color.

**Modals** ([TYPECHECKED], instantiated headlessly). `src/modals.ts`. `ConfirmModal` (title, one-sentence body, Cancel plus a CTA that is `setWarning()` red in danger mode, and an `onCancel` callback that fires on any dismissal that is not confirmation) and `TypedConfirmModal` (adds a required-text field that keeps the red CTA disabled until the exact string is typed). Both add `kbc-root` to their own `containerEl` because modals render outside the panel subtree and would otherwise receive no tokens.

**Notices and progress** ([TYPECHECKED], semantics asserted headlessly). `src/notify.ts`. Covered in section 5.

**Inline error box** ([NEVER-RUN]). `div.kbc-inline-error` with a Lucide `alert-triangle` and a message, created by `DocxView.showInlineError`. Used for failures that must survive longer than a toast.

**Context menu entries** ([NEVER-RUN]). Two `file-menu` registrations in `src/main.ts`: "Export to DOCX" (icon `file-output`) on `.md` files, "Convert to Markdown" (icon `file-input`) on `.docx` files. Native `Menu` API, no custom UI.

**Commands** ([NEVER-RUN]). Five, all palette-only: `export-to-docx`, `import-docx` (opens an OS file picker through a hidden `<input type=file>`), `process-kb-notes`, `toggle-kb-preview`, `clear-log`.

**Absent by design**: ribbon icon, status bar item, StatusBlock footer, internal tabs, dense tree list, pills or badges, empty states, forms beyond the settings tab. This plugin has no backend and no long-lived connection state, so rule 4's status-and-refresh line and rule 6's StatusBlock do not apply to it.

## 2. CSS naming and prefix

- **Prefix**: `kbc-`, single and universal, in `styles.css` and in every TypeScript call site. It replaced three inconsistent prefixes (`kb-preview-`, `docx-preview-`, `kb-converter-`) during the migration.
- **Class count**: 28 distinct `kbc-` classes in `styles.css` ([TYPECHECKED], counted with `grep -oE '\.kbc-[a-z0-9-]+' styles.css | sort -u | wc -l`).
- **State-class convention**: compound state classes are never styled bare. The only one in use is `is-active`, written as `.kbc-preview-toggle.is-active`, nested under the prefixed parent per rule 3.
- **Obsidian utility classes reused as-is, never restyled globally**: `mod-cta` (the DOCX toolbar's primary button), `mod-warning` (applied through the `setWarning()` API rather than as a literal string, on every danger CTA), and `setting-item` (produced by the native `Setting` API). No global overrides of any of them exist.
- **Third-party class handling**: docx-preview's own `.docx-wrapper` output is overridden only as a descendant of `.kbc-docx-container`, never as a bare global selector. Details and the reasoning in sections 8 and 10.

## 3. Tokens

**Where declared**: on the `.kbc-root` container class in `styles.css`, never on `:root`. Nothing this plugin ships defines a custom property at document scope.

**Static tokens** (the full set, [TYPECHECKED]):

```
--kbc-space-1: 4px;
--kbc-space-2: 8px;
--kbc-space-3: 16px;
--kbc-radius-s: var(--radius-s, 4px);
--kbc-radius-m: var(--radius-m, 8px);
--kbc-font-label: var(--font-smallest);
--kbc-font-body: var(--font-ui-small);
--kbc-font-h1: 1.6em;
--kbc-font-h2: 1.3em;
--kbc-font-h3: 1.1em;
```

The three `--kbc-font-h*` values are a plugin-local addition, not part of the shared scale. They exist because the kit's 2-step type scale covers UI chrome (label and body) and has no heading step, while the KB Preview overlay renders document content that needs one. They are relative units so they track the reading view rather than fighting it. This is filed as an open question in section 10 rather than treated as settled.

**Dynamic tokens** (set from TypeScript at injection time, [TYPECHECKED]): `--kbc-brand-heading`, `--kbc-table-header-bg`, `--kbc-table-header-text`, `--kbc-table-border`. Published by `applyExportPalette` in `src/main.ts` onto each preview container. Mechanism and rationale in section 7; this is the single most transferable thing in the project.

**Surfaces carrying the container class** (all four owned surfaces, [TYPECHECKED]): the settings tab container (`src/settings.ts`), the DOCX view content element (`src/views/docx-view.ts`, which also gets `kbc-docx-view`), both injected preview containers (`src/main.ts`, as `kbc-root kbc-preview-before` and `kbc-root kbc-preview-after`), and both modals (`src/modals.ts`, self-applied). The header toggle button deliberately does not carry it: it lives in core's view-actions area outside the plugin's subtree, and it consumes only raw Obsidian variables.

**Obsidian native variables consumed** (the complete list, [TYPECHECKED]): `--background-modifier-border`, `--background-modifier-error`, `--background-primary`, `--background-secondary`, `--interactive-accent`, `--text-accent`, `--text-error`, `--text-muted`, `--shadow-s`, `--font-smallest`, `--font-ui-small`, `--radius-s`, `--radius-m`.

**Color literals in `styles.css`: zero** ([TYPECHECKED], verified with `grep -cE '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\('`, which returns 0). Every color is either a native Obsidian variable or one of the four dynamic properties above. Pixel values appear only in the token declarations themselves and in border widths.

## 4. Icons

- **Alphabet**: Lucide exclusively, the set Obsidian bundles. No inline SVG, no icon font, no custom icon system.
- **How rendered**: `setIcon()` from the Obsidian API, plus the `setIcon(name)` method on `MenuItem` and the icon argument to `view.addAction()`.
- **Every call site** ([TYPECHECKED]): `src/main.ts:109` `.setIcon('file-output')` (export menu item), `src/main.ts:123` `.setIcon('file-input')` (convert menu item), `src/main.ts:283` `setIcon(toggleBtn, isEnabled ? 'file-check' : 'file-text')` (header toggle, swapped on every state change), `src/views/docx-view.ts:85` `setIcon(icon, 'alert-triangle')` (inline error box). The toggle's initial icon is also supplied as the first argument to `view.addAction('file-text', ...)`.
- **Fallback behavior**: none, and this is a real if small risk. `setIcon` with an unknown name silently renders nothing rather than throwing, so a Lucide rename upstream would produce an invisible button with a working click target and no error anywhere. The toggle would still be operable and still announce its state through `aria-pressed` and its label, so the failure would be visual only. Nothing in the code guards against it.
- **Unicode glyphs**: none in any icon position. The only unicode in the UI is the `✓` and `✗` prefix inside toast text from `notify.ts`, which is text content rather than an icon, and which is itself the subject of an open rulebook conflict (section 10).

## 5. Feedback

**Toasts** ([TYPECHECKED], semantics asserted headlessly). `notify(message, kind)` in `src/notify.ts`, copied verbatim from the demo kit. Prefixes `✓ ` for success and `✗ ` for error, no prefix for info; errors last 8000ms, everything else 4000ms. All 15 formerly bare `new Notice()` call sites were migrated; `grep -rn "new Notice(" src/ | grep -v notify.ts` returns nothing.

**Progress** ([TYPECHECKED], asserted headlessly). `notifyProgress(label)` returns `{update(done, total), finish(message), fail(message)}` backed by a single `Notice` with duration 0 that is mutated in place through `setMessage` and hidden on completion. Three operations use it: export to DOCX, import through the file picker, and conversion of a vault `.docx`. The progress object is threaded into `saveConversionResult`, whose image-writing loop calls `update(i + 1, total)` per file, so extracting eleven images reads as "Importing x: 3/11" instead of appearing to hang. Cancellation paths call `finish` with a neutral message rather than `fail`, since a declined overwrite is not an error.

**Persistent errors** ([NEVER-RUN]). One case: a DOCX that fails to render in the file view. It produces `div.kbc-inline-error` (error-tinted border, `alert-triangle`, message) inside the preview container and stays until the file is reloaded. This is deliberate and is the correct side of rule 6's role split: a render failure is a standing condition, not an event, and a toast that vanishes after four seconds is exactly wrong for it. The previous version of this document listed the inline box as a wart for being inconsistent with the Notice paths; that judgment was backwards and the Notices were the thing out of line.

**Status blocks**: None. No backend, no connection state, nothing long-lived to report.

**Logging as feedback** ([TYPECHECKED]). `src/utils/logger.ts` writes to `kb-converter.log` inside the plugin's own folder, with the path derived from `manifest.dir`. Info, warning, and error always write; debug is gated behind the Advanced settings toggle and defaults to off. Writes are queued and serialized through `adapter.append`, and the file is trimmed on an amortized schedule rather than per call. The user relies on this log instead of copying from the developer console, so the gate deliberately does not suppress anything above debug level.

## 6. Destructive confirmation

Every destructive path is gated, and there is no preference to turn confirmation off, per rule 4.

| Action | Tier | Why |
| --- | --- | --- |
| Overwrite an existing `.docx` on export | Standard `ConfirmModal`, danger CTA | Single known file, named in the body text, and the user chose the target. [TYPECHECKED] |
| Overwrite an existing `.md` on import | Standard `ConfirmModal`, danger CTA | Same shape. Confirmed up front, before any images are written, so a declined import leaves nothing behind. [TYPECHECKED] |
| Delete the source `.docx` after conversion | Standard `ConfirmModal`, danger CTA | Irreversible vault deletion, so it cannot stay silent. Deliberately confirmed per deletion rather than once at the setting, because the setting is sticky and the deletion is not. [TYPECHECKED] |
| Clear the log file | Standard `ConfirmModal`, danger CTA | Diagnostic history the user actively depends on, and losing it mid-investigation is expensive. Cheap to confirm. [TYPECHECKED] |
| Reset all settings to defaults | Standard `ConfirmModal`, danger CTA, inside the danger zone | Wipes every preference at once, but it is recoverable by re-entering them and touches no vault content, so it does not warrant the typed-name tier. [TYPECHECKED] |

**Typed-name tier (`TypedConfirmModal`)**: present in `src/modals.ts` but unused. The plugin has no catastrophic bulk operation (no purge, no delete-all, no multi-file batch). It is kept rather than deleted so the kit copy is not forked, which is a tradeoff noted in section 9.

## 7. Reusable patterns

### 7.1 The dynamic palette bridge

**The problem it solves.** Some plugins render a preview of output that is styled by constants living in TypeScript rather than by the theme. Here, the KB Preview overlay exists to show what the exported Word document will look like, and that document's brand colors come from `COMPANY_STYLES` in `src/generators/company-styles.ts` plus the user's `tableStyle` setting. The obvious implementation duplicates those hex values into `styles.css`, which is what this plugin did for months: three copies of the brand blue for the heading levels, four more for the revision-history table, and a hand-written `.theme-dark` block patching two of them because the hardcoded table header looked wrong on a dark background. Nine color literals in total, guaranteed to drift from the export the moment either source changed, and in direct violation of rule 1.

**The mechanism.** Do not put the color in the stylesheet at all. Publish it from TypeScript as a container-scoped custom property at the moment the container is created, and let the stylesheet reference only the property name.

In `src/main.ts`, `performInjection` creates each preview container with `kbc-root` plus its positional class, then calls:

```ts
private applyExportPalette(container: HTMLElement): void {
    const table = this.settings.tableStyle;
    container.style.setProperty('--kbc-brand-heading', `#${COMPANY_STYLES.headingColor}`);
    container.style.setProperty('--kbc-table-header-bg', `#${table.headerBackground}`);
    container.style.setProperty('--kbc-table-header-text', `#${table.headerTextColor}`);
    container.style.setProperty('--kbc-table-border', `#${table.borderColor}`);
}
```

and `styles.css` then contains only:

```css
.kbc-preview-h1 { color: var(--kbc-brand-heading); }
.kbc-preview-table th { background: var(--kbc-table-header-bg); color: var(--kbc-table-header-text); border: 1px solid var(--kbc-table-border); }
```

**Why this is legitimate rather than a loophole.** Rule 1 bans hardcoded colors in stylesheets and permits inline styles only when the value is genuinely dynamic, giving the example of rendering a swatch for a variable name held in a JS string. These values are exactly that case: they originate in TypeScript, one of them is user-editable through settings, and neither is knowable at stylesheet-authoring time. The inline write is four `setProperty` calls on a container, not per-element styling, and every actual rule lives in the stylesheet.

**What it bought.** Nine color literals deleted. The entire `.theme-dark` override block deleted, because the table now renders the colors the DOCX will actually contain in both light and dark, which is what a preview is for. Drift between preview and export became structurally impossible: there is one source per value. The count of color literals in `styles.css` went to zero, which no amount of careful editing had achieved before.

**Why it may generalize.** The rulebook currently handles brand identity through a documented exception (section 12 tells this plugin to keep the DOCX brand color out of scope while single-sourcing the preview). This pattern removes the need for the exception: a brand constant can live in code, be published to a container, and be consumed by a compliant stylesheet, with no literal anywhere in CSS and no exemption required. Any plugin previewing styled output, or deriving color from user configuration, can use it unchanged. Offering it to the kit as the general answer to "my colors come from code" is the strongest recommendation in this document. Whether it should replace the exception is the user's call, so it is also filed in section 10.

### 7.2 Settings sections that survive a re-render

`src/settings.ts`. Native `<details>` sectioning plus dependent controls is a trap: any control that calls `this.display()` to show or hide a dependent field rebuilds the whole tab, and every section slams shut. The fix is six lines: keep a `Set<string>` of open section titles on the tab instance, seed it with the sections that should start open, re-apply it when building each `<details>`, and update it from the element's `toggle` event. Offered to the kit as part of whatever section component it grows, because every plugin adopting collapsible settings will hit this and the symptom (the page collapsing when you flip an unrelated toggle) reads as an Obsidian bug rather than your own.

### 7.3 Self-disconnecting MutationObserver for injected content

`setupScrollPersistence` in `src/main.ts`. Any plugin injecting content into Obsidian's virtualized reading view needs to re-inject when the virtual scroller strips it. The naive observer self-destructs; the guarded version is in section 8.2. Worth lifting as a kit utility if more than one plugin ends up doing reading-view injection, which depends on the ruling in section 10.

### 7.4 Progress threading through a long loop

`notifyProgress` is the kit's, but the plumbing is worth copying: create the progress object in the command handler, pass it as an optional parameter into the worker that does the loop (`saveConversionResult(result, basename, outputFolder, progress?)`), and have the worker call `update(i + 1, total)`. Optional so the worker is still callable without one. This is the difference between a progress API existing and a progress API being used where it matters.

### 7.5 Headless UI harness

Not a component, a testing technique, and the reason several claims in this document are `[TYPECHECKED]` rather than pure `[NEVER-RUN]`. Obsidian plugin UI is normally untestable outside the app, so a roughly 130-line stub module providing `App`, `Plugin`, `Modal`, `Setting`, `PluginSettingTab`, `Notice`, `setIcon`, and a tiny fake element class (`createEl`, `createDiv`, `addClass`, `setAttr`, `empty`, plus `walk`/`find`/`all` helpers for assertions) is enough to execute a 582-line settings tab end to end, count its sections, assert the standard block is present, and prove `display()` is idempotent across re-renders. Bundled with `esbuild --alias:obsidian=<stub>` and run under Node. It cannot tell you anything about layout, CSS, or real event flow, and must never be reported as live verification, but it catches the class of error where a settings rewrite throws on the third conditional branch. The stub currently lives in a scratch directory, not in the repo; promoting it into a shared kit as a test fixture is a suggestion, not a claim that it exists as shared code.

## 8. Failure knowledge

The silent ones first, since those are the ones that cost real time.

### 8.1 The log file that was never written

**Looked like from outside**: nothing at all. The plugin worked, the console showed its messages, and the log file simply stayed empty or absent. The user's whole reason for having a file logger is to avoid copying from the developer console, so the feature being silently dead defeated its purpose without ever announcing itself.

**Cause**: `Logger` hardcoded its path to `.obsidian/plugins/kb-converter/kb-converter.log`. In Vault-Test the plugin is symlinked under the directory name `obsidian-kb-converter`, so the path did not exist and every write failed into a caught-and-consoled error. The same hardcoding is why a stray `kb-converter.log` had accumulated in the repo root and ended up committed to git.

**Fix**: derive the path from `manifest.dir`, the folder Obsidian actually loaded the plugin from, and pass it into the constructor (commit b7e1a39). The log file was also untracked and gitignored.

**Lesson worth generalizing**: any plugin writing beside itself must use `manifest.dir` rather than an assumed folder name, because the folder name is the symlink's name and need not match the manifest id.

### 8.2 The MutationObserver that would re-inject forever

**Looked like from outside**: it never shipped, because it was found by reading during the audit rather than by experiencing it. Had it shipped, the symptom would have been the reading view becoming progressively less responsive while scrolling a previewed note, with no error, and with the plugin's own disk writes amplifying it.

**Cause**: the scroll-persistence observer re-injected whenever either container was missing, expressed as `if (!hasBefore || !hasAfter)`. When a document produces no after-body content (every after section skipped or absent), `performInjection` never creates `.kbc-preview-after`, so the condition is permanently true. Each mutation triggered a re-injection, which mutated the DOM, which re-fired the observer.

**Fix**: two changes, both necessary. Only treat a container as missing if it *should* exist (`const missingAfter = !!after && !previewSizer.querySelector('.kbc-preview-after')`), and disconnect the observer around the plugin's own DOM writes, re-observing afterwards. Either alone leaves a loop or a race.

**Chained failure**: this bug was made materially worse by a different component. The original logger rewrote the entire log file on every single call, and the observer's re-injection path is heavily instrumented with debug logging, so an observer loop became an unbounded sequence of full-file disk rewrites. Two independently reasonable-looking pieces of code multiplied into something much worse than either. Both were fixed in the same pass (commit f9e19c4), and debug logging is now gated off by default, which also defuses the amplifier.

### 8.3 The `<details>` sections that collapsed on every toggle

**Looked like from outside**: flipping any setting with a dependent field (image handling, output directory, insert-source-callout, auto-apply-template) snaps every section on the page shut, scrolling the user back to the top. It reads as an Obsidian quirk, not as plugin behavior, which is what makes it insidious: you file it as "settings are janky" and never chase it.

**Cause**: dependent controls call `this.display()`, which empties `containerEl` and rebuilds. `<details>` open state is DOM state, so rebuilding discards it.

**Fix**: a `Set<string>` of open section titles held on the tab instance, seeded with the default-open section, re-applied when constructing each `<details>`, and kept current from the element's `toggle` event. The headless harness asserts that a second `display()` produces the same section count rather than duplicating or throwing.

### 8.4 The regex hoist that crashed the plugin at load

**This is the case where a fix caused the next failure**, and it is the reason the smoke harness exists.

**Cause**: a performance fix. `formatInlineCliCommands` was rebuilding a large alternation regex from the CLI command list on every single line of an imported document, so the regex was hoisted to a `static readonly` class field. The command list contains `g++` and `clang++`. Unescaped, `+` is a regex quantifier, and `(g++|clang++)` is not a valid pattern. Because the field is a static class initializer, the throw happened at module evaluation time.

**Looked like from outside**: this would have been a loud failure in the worst possible place. Not a broken import, but the entire plugin failing to load, with a `SyntaxError: Invalid regular expression: Nothing to repeat` and no obvious connection to the import feature it came from.

**Caught by**: the Node smoke harness, on the first run after the change, before the code was ever committed. The harness had been written minutes earlier for unrelated reasons.

**Fix**: escape every command name when building the alternation (`cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`).

**Lesson**: hoisting work into a static initializer moves its failure mode from "this operation breaks" to "this module cannot be imported". That trade is usually still correct, but it deserves a test.

### 8.5 The third-party renderer override fight

**Looked like from outside**: a rendered DOCX sitting on pale page-colored panels that ignore the Obsidian theme, with the plugin's own CSS appearing to have no effect.

**Cause**: docx-preview emits its own DOM (`.docx-wrapper` and descendants) and applies inline styles to it, and inline styles beat any external stylesheet rule regardless of specificity.

**What the code does**: `!important` on the background properties, which is the only lever that outranks an inline style without resorting to JavaScript. The important part of the lesson is not the `!important`, it is the scoping: the overrides are written as `.kbc-docx-container .docx-wrapper`, never as a bare `.docx-wrapper`. A bare global selector here would reach into any other plugin or theme component that ever renders docx-preview output, which is a cross-plugin collision waiting to happen, and it would be invisible to whoever wrote the other component.

**What it taught**: when an embedded library's DOM must be restyled, the rule that matters is that every override is a descendant of a container the plugin owns. The `!important` is a local necessity; the scoping is a shared-contract obligation. The rulebook currently says nothing about this category (section 10).

### 8.6 The three quiet data losses in the export pipeline

Grouped because they share a shape: the export silently produced a document missing something the note contained, with no error, no log line, and no visual cue. A user proofreading their own familiar document is unlikely to notice an absence.

- **Obsidian image embeds**: `![[screenshot.png]]` produced nothing. The transclusion resolver deliberately skips image embeds, and the wiki-link plugin then stripped the `[[...]]` portion, leaving a stray `!` and no image node. Only standard `![](url)` images ever reached the generator. Fixed by converting image embeds to standard markdown images before parsing, preserving the optional `|width` through the alt text.
- **Strikethrough**: GFM `delete` nodes hit the inline handler's default case, which only emits nodes carrying a `value`. A `delete` node has children instead, so its text vanished entirely.
- **Callout contents**: the callout AST node kept only `paragraph` children, so any list, code block, or nested quote inside a callout was dropped from the DOCX.

All three fixed in commit f9e19c4, along with links losing their URLs (exported as plain text with no hyperlink) and ordered lists silently renumbering from 1 regardless of their declared start.

### 8.7 The command that did nothing

**Looked like from outside**: running "Toggle KB Preview mode" from the command palette appeared to work (the header button changed state) but no overlay ever appeared. Toggling with the button worked fine, so the feature looked intermittently broken rather than consistently.

**Cause**: injection lived inside the button's click handler. The command only flipped the state map and called `rerender`.

**Fix**: extract `applyKBPreviewState` and call it from both paths.

### 8.8 The setting that only applied half the time

**Looked like from outside**: importing a DOCX through the file picker always extracted images to files, ignoring "Image handling" entirely, while right-clicking a `.docx` in the vault honored it. Same feature, same setting, two behaviors depending on entry point.

**Cause**: `importDocx` called `converter.convert(buffer, basename)` and omitted the third argument, which defaults to `'extract'`. The vault path passed it.

**Lesson**: a default parameter value turns "forgot to pass the setting" into "silently used a different setting" rather than a type error.

### 8.9 Shared `data.json` across vaults

Not a bug, a property that behaves like one. The repo is symlinked into both Vault-Ahead and Vault-Test, so the two vaults share a single `data.json`. Changing a setting in one changes it in the other, and a settings reset in one wipes the other's. Documented in the README so it is not rediscovered as a mystery.

### 8.10 The settings load that handed out the defaults object itself

**Looked like from outside**: nothing, in the normal case, which is why it survived a full code evaluation and a rulebook audit without being noticed. Settings saved and reloaded correctly, every control worked, and the corruption was invisible until a vault had a `data.json` missing a nested key. Then edits to that section wrote through into the module constant for the rest of the session, and "Reset all settings" reported success while restoring the already-corrupted values.

**Cause**: `loadSettings` merged with `Object.assign({}, DEFAULT_SETTINGS, await this.loadData())`. The merge is shallow, so any nested object absent from `data.json` was not copied, it was aliased: `this.settings.importSettings` and `DEFAULT_SETTINGS.importSettings` became the same object. The settings tab then mutates nested fields in place at 17 sites.

**Why it stayed hidden**: three separate things conspired.

- The obvious grep undercounts. Only 4 of the 17 write sites say `this.plugin.settings.importSettings`; the other 13 go through a local alias established once at `settings.ts:226` (`const importSettings = this.plugin.settings.importSettings`), so a search for the settings path finds a quarter of the exposure.
- The reset path looked more wrong the closer it was examined, and was in fact the decoy. It used `JSON.parse(JSON.stringify(DEFAULT_SETTINGS))`, a correct deep clone. The clone was never the problem; its source had already been mutated. A reviewer who checks the reset line concludes the code is careful.
- The trigger is not "fresh install". It is any nested key absent from `data.json`, which includes an older install predating a newly added settings group. A fresh-install-only reading makes it look like a case nobody hits.

**What it nearly cost**: the sharpest consequence is that reset could not disarm `deleteSourceAfterConversion`. A user who turned on source deletion, hit a problem, and reset everything would have been told the settings were restored to defaults while the deletion setting stayed on. The only thing that kept that from being data loss is the per-deletion confirmation added in the rulebook-compliance pass (d917e73), for unrelated reasons. That containment was luck, not design: before that commit the same defect would have silently kept deleting source files after a reset that claimed to have stopped it.

**Fix** (commit 19683b0), two lines and a comment that says not to simplify them: `Object.assign(structuredClone(DEFAULT_SETTINGS), await this.loadData())` on load, and `structuredClone(DEFAULT_SETTINGS)` on reset. Verified by 13 headless checks over three cases: a fresh install, a `data.json` missing `kbPreview`, and a control asserting the old shallow merge still aliases, so the test would fail if the fix were reverted.

**Found by**: a read-only review from the vault-spec-maintainer session, not by this project's own audits. Worth recording, because it says something about what code reading catches. Two passes over this file by the session that wrote it missed a defect that a cold reader with no stake in the code found by looking at one line.

**Lesson worth generalizing to every plugin here**: `Object.assign({}, DEFAULTS, loaded)` is the standard Obsidian settings idiom and it is wrong for any settings interface with nested objects. It aliases rather than copies, and the damage lands on the module constant, which is shared by the load path, the reset path and every default-value read. Use `structuredClone` of the defaults as the merge target. A related defect remains unfixed and is deliberately out of scope: `Object.assign` replaces a nested object wholesale, so a `data.json` carrying a *partial* nested group loses its sibling defaults as `undefined`. Some call sites happen to have `||` fallbacks, which is containment by accident again.

### 8.11 The preamble hider that only ever hid the title

**Looked like from outside**: KB Preview rendered its frontmatter sections correctly, and the document's own H1 disappeared as intended, so the feature read as working. Below the injected sections the body's preamble paragraphs were still there, duplicating in prose what the Purpose section had just said. Easy to read as a content problem with the note rather than as a bug, which is why it survived two commits aimed specifically at this function (d1efb51, then 8c50c3c, whose message says it stopped relying on section wrappers).

**Cause**: the walk started from `h1.closest('.markdown-preview-section')`. In the live reading view the sizer itself carries both classes: its className is `markdown-preview-sizer markdown-preview-section`. So `closest` returned the sizer, not a block wrapper inside it, and the sizer's `nextElementSibling` is nothing. The loop body never ran. The H1 was hidden by a separate line above the loop, which is why exactly one element, the title, was ever hidden.

**How it was found**: live over CDP on 2026-10-15, by counting `.kbc-preview-hidden` elements in the real DOM (one, the H1) and then printing the ancestor chain, which showed `closest` resolving to the sizer with `same-as-sizer: true` and an empty sibling list.

**Fix**: climb from the H1 to whichever ancestor is a direct child of the sizer (Obsidian wraps each rendered block in an `.el-*` div) and walk siblings from there. The comment in `hidePreamble` names the trap explicitly, because `closest('.markdown-preview-section')` is the reading that looks correct.

**Lesson worth generalizing**: `closest()` against a class that the container also carries silently returns the container. In Obsidian's reading view, `.markdown-preview-sizer` and `.markdown-preview-section` are the same element, so any sibling walk anchored on the latter is a no-op. Anchor on "the ancestor that is a direct child of the known root" instead of on a class name.

### 8.12 The brand color that the theme quietly outranked

**Looked like from outside**: the whole point of publishing `--kbc-brand-heading` from `COMPANY_STYLES` is that the preview and the exported DOCX cannot drift apart. In the running app every injected heading was the theme's heading color (orange under Minimal Extended, dark), while the DOCX it previews uses `#4F81BD`. The preview looked fine on its own, which is the problem: you only see the defect by holding the two side by side, and the variable was present and correct the whole time, so inspecting the custom property proved nothing.

**Cause**: specificity. The rules were written as `.kbc-preview-h1/h2/h3`, a single class, 0,1,0. Obsidian's own `app.css` carries `.markdown-rendered h2 { color: var(--h2-color) }` at 0,1,1, and our containers are injected inside `.markdown-rendered`. The theme wins every time.

**How it was found**: live over CDP. The screenshot taken before the fix shows it, every injected heading in theme orange: ![[kb-preview-live-2026-10-15.png]] (it also shows failure 8.11, the two preamble paragraphs still visible below the divider). Computed color was `rgb(255, 131, 43)` while `--kbc-brand-heading` on the same element resolved to `#4F81BD`, and a sweep of every matching rule that sets `color` returned `.markdown-rendered h2` from app.css alongside our own.

**Fix**: scope each heading rule under the container class (`.kbc-root .kbc-preview-h2`, 0,2,0). No `!important`. Verified live afterwards: all three heading levels, in both the before and after containers, compute to `rgb(79, 129, 189)`.

**Lesson worth generalizing, and a correction to how this plugin reads rule 3**: injecting into core DOM means inheriting the core stylesheet's specificity, not just its tokens. A single plugin class is not enough to style anything inside `.markdown-rendered`. This applies to every rule in the injected overlay, not only headings, so the container-scoped form is the default for that overlay rather than a fix for one case.

**A probe bug worth recording with it**: the first sweep for matching rules returned nothing at all, which looked like "our stylesheet is not loaded". It was a bug in the probe, not in the plugin: modern Chrome gives every `CSSStyleRule` an empty `cssRules` list for nested CSS, so a walker that tests `if (r.cssRules)` before `r.selectorText` recurses into every style rule and inspects none of them. A tool that reports "no rules match" when it has actually skipped all of them is worse than one that errors.

### 8.13 The third-party override that was renamed out from under itself

**Looked like from outside**: a rendered DOCX sitting on a mid-gray slab in a dark theme, with the plugin's own CSS appearing to have no effect. Exactly the symptom recorded in 8.5, which was supposedly fixed.

**Cause**: not the inline styles this time, but the selector. `renderDocx` passes `className: 'kbc-docx-body'` to `docxPreview.renderAsync`, and docx-preview derives the wrapper class from that option, so what it emits is `.kbc-docx-body-wrapper`. The override block still targeted `.kbc-docx-container .docx-wrapper`, the library's default name, which never appears in this plugin's DOM. Every rule in that block matched nothing, including the ones carrying `!important`. The fix recorded in 8.5 and the decision to namespace the library's output were correct individually and cancelled each other out.

**How it was found**: live over CDP, by reading the computed background of the rendered wrapper (`rgb(128, 128, 128)`, the library's own gray) and then listing the container's children, which showed `.kbc-docx-body-wrapper` where the CSS expected `.docx-wrapper`. The screenshot taken before the fix shows the gray band around the white page, with the toolbar and its icons above it: ![[docx-view-live-2026-10-15.png]]

**Fix**: point the overrides at `.kbc-docx-body-wrapper`, keeping the container scoping. Verified live: the wrapper now computes to `rgb(22, 22, 22)`, matching `--background-primary`, with the page itself still white and selectable. A second defect in the same block surfaced during that check: the page's `box-shadow: var(--shadow-s)` was also inert, because docx-preview sets a shadow inline and an inline style outranks any external rule without `!important`. That rule now carries `!important` for the same documented reason as the background, and the page's shadow computes from the theme token.

**Lesson worth generalizing**: renaming a third-party component's root class and styling that component are the same change and must move together. An override block written against a library's default class names is invisible to anyone reading the renderer call that renames them, and vice versa. Neither file looks wrong on its own. The only reliable check is to read the computed style of the live element, since dead CSS is silent by construction.

### 8.14 The source DOCX deleted after an import the user had cancelled

**Looked like from outside**: convert a `.docx` whose `.md` already exists, answer No to the overwrite confirm, and the import stops as asked. With "Delete source after conversion" on, a second confirm then offered to delete the DOCX, and answering Yes removed it. The vault was left with the old note and no source document, and nothing in the log said the two answers were related.

**Cause**: `saveConversionResult` returned `void`, so declining the overwrite was indistinguishable from a completed save. `convertDocxFromVault` went straight on to the delete block, whose own confirm said only that the file would be permanently deleted. Both confirms were correct in isolation; the second one asked about a state the first had just prevented.

**How it was found**: while rewriting the delete confirm to name what survives (rule 7). The sentence "the converted note is kept" could not be written truthfully, because at that point in the code nothing knew whether a note had been written. Found by reading, not by running: the sequence has not been exercised in Obsidian.

**Fix**: `saveConversionResult` resolves to the markdown path, or null when nothing was written, and the delete is offered only for a path. The confirm now names the note and the exact number of images that are kept.

**Lesson worth generalizing**: a confirm that has to name what survives forces the code to know whether the preceding step happened. Writing the sentence found the defect, which a confirm phrased only as "this cannot be undone" never would have.

## 9. Known inconsistencies

- **The shared kit is copied, not imported.** `src/notify.ts` and `src/modals.ts` are verbatim copies from obsidian-ui-kit-demo. Any fix to the kit has to be re-applied here by hand, and there is no mechanism that would tell anyone the copies had diverged. This is the single largest structural inconsistency, and its resolution is blocked on an unanswered question (section 10).
- **`TypedConfirmModal` ships unused.** Dead weight kept so the kit copy is not forked. Defensible while the copies are verbatim, indefensible once the kit is a real dependency.
- **Two near-duplicate renderers remain.** `src/generators/frontmatter-sections.ts` (DOCX) and `src/generators/html-section-generator.ts` (preview HTML) still walk the same `FlexibleField` shapes in parallel. The migration shared their type guards, field registry, and style constants, which removed the worst of the drift risk, but a schema addition still means editing two walkers. Deliberately deferred, since the unification is better done as the first step of the planned new-layouts work than as a styling change.
- **Plugin-local heading scale.** `--kbc-font-h1/h2/h3` duplicate a concept the shared scale should probably own. See section 10.
- **DOCX styling has no UI.** `calloutStyles` (six callout types, three fields each), `codeBlockStyle`, and `tableStyle` all live in `KBConverterSettings` and drive export appearance, and all are editable only by hand-editing `data.json`. Since 2026-11-25 the settings tab shows the values in effect as read-only swatches rather than only naming the file (user ruling), which makes the gap legible but does not close it.
- **CONSUMER, not source, for two components that do not exist anywhere yet.** Recording these as demand signals:
  - **A mapping editor.** This plugin's frontmatter-to-document-section mapping is entirely config-driven with no user-facing UI: `KB_FIELD_REGISTRY` (canonical key, display label, heading-match prefixes) and `DOCUMENT_FIELD_CONFIGS` (section order per document type) in `src/types/document-schemas.ts`. Users can neither see nor change which frontmatter fields map to which sections, in which order, per document type, without editing TypeScript. If a shared kit grows a mapping or field-ordering editor, this plugin is an immediate consumer. It has nothing to offer as a source.
  - **A color-swatch and style-row component.** The DOCX styling settings above are exactly the shape such a component would serve: a repeating row of (label, color swatch, numeric field). The decision to leave them data.json-only was made because building that UI by hand was out of scope, not because the settings should stay hidden. Again a consumer, not a source.
- **[[rulebook-migration]] still reads as an open violation list.** It carries a status note saying the items are implemented, but the body is written in the present tense of the audit. It is a historical record now and should be read as one.

## 10. Open questions requiring a ruling

None of these are resolved locally. Where the code already does something, that is recorded as a local stopgap that may need unwinding, not as an answer.

**10.1 Is injection into core reading-view DOM allowed, exempted, or banned? (This plugin's unruled case.)**

KB Preview injects two containers into `.markdown-preview-sizer`, adds a hidden class to the note's own H1 and its following preamble nodes, and runs a per-file `MutationObserver` to re-inject when the virtual scroller strips the containers. Rule 3 bans injecting plugin DOM into core-owned elements, and grants workspace-navigator a named exemption for its tab indicator. This plugin's case has never been ruled on, although its previous inventory explicitly asked for a ruling.

Why it is by design rather than an accident: the feature's entire purpose is to make a note render as the document it will be exported as, which means the frontmatter-derived sections have to appear inline with the note's own body content, in the reading view, in document order. A side panel would not be the same feature. There is no Obsidian API for contributing blocks into a note's rendered output at chosen positions; the sanctioned mechanism, a markdown post-processor, receives blocks as they render and is well suited to hiding or decorating existing content but fights the pipeline when inserting new top-level content, which is why an earlier post-processor implementation was abandoned (the comment recording that is still in `src/main.ts`). The current approach is also the most Obsidian-version-fragile code in the plugin: it depends on the class names `.markdown-reading-view` and `.markdown-preview-sizer` and on the virtual scroller's behavior.

Options: (a) grant a named exemption as workspace-navigator has, with the fragility accepted and documented; (b) ban it and require a redesign onto a markdown post-processor, which is a feature redesign rather than a styling migration and would change what the feature can do; (c) define a narrow sanctioned pattern for reading-view augmentation that several plugins could share, if others need it too. Recommendation: (a) now, with (c) as the better long-term answer if any second plugin turns out to need reading-view injection. Left open.

**10.2 Does a plugin inherit the theme's ground or paint its own?**

This plugin inherits: it consumes 13 native Obsidian variables and defines no ground of its own. Noted as context for the cross-plugin decision, not as a vote. Left open.

**10.3 The notify glyph conflict (rule 6 versus rule 8).**

Rule 6 requires a glyph prefix distinguishing success from error on notices. Rule 8 bans unicode glyph icons. `Notice` takes a string, so it cannot host a Lucide icon without constructing a `DocumentFragment`. The kit's `notify.ts` resolves this by emitting `✓ ` and `✗ `, which means every plugin that copied it verbatim, this one included, now carries a rule 8 violation that arrived through the sanctioned kit. Options: (a) declare notice glyphs an explicit exception to rule 8, since they are text content rather than icons; (b) rewrite the kit's `notify` to build a `DocumentFragment` with a real Lucide icon and pass that to `Notice`, which the API supports; (c) drop the glyphs and distinguish by duration and wording alone. Recommendation: (b) if the kit is going to be a real dependency, since it removes the conflict rather than carving around it, with (a) as the cheap interim. Left open, and explicitly not patched here, because the whole point of the kit copy is that it matches the kit.

**10.4 Where does the shared kit actually live?**

Recording the pointer as dead rather than choosing a successor. The rulebook (rule 11 and this plugin's README) names `obsidian-core-utilities` as the destination for `notify.ts` and `modals.ts`. That project was deprecated on 2026-08-17, nothing imports it, and the ecosystem guidance file for this tree says it is not to be revived. So the stated destination does not exist, and the copies here have no path to becoming imports until a new home is named. This plugin has no stake in which home is chosen and will follow whatever the ruling is. Left open.

**10.5 Three categories the rulebook is silent on.**

- **Embedded third-party renderers.** This plugin is the worked example (docx-preview). Proposed rule, offered as input rather than adopted: overrides of a third-party library's classes are permitted only as descendants of a plugin-prefixed container, never as bare global selectors, with `!important` allowed where the library uses inline styles. The code already follows that shape, but that is a local implementation choice, not a ruling.
- **Content typography as distinct from UI chrome.** The kit's 2-step type scale covers label and body. This plugin renders document content in the preview overlay and needs headings, which is why `--kbc-font-h1/h2/h3` exist locally. Options: add a content scale to the kit, declare content typography out of scope and let plugins define their own, or require use of Obsidian's `--h1-size` family (which sits outside rule 1's listed variable families and would need that list amended). Left open.
- **Repeating structured config editors.** See the color-swatch and mapping-editor demand in section 9.

**10.6 Two gaps in rule 1's allowed-variable list, currently worked around locally.**

Rule 1 enumerates the permitted native variable families as `--background-*`, `--text-*`, `--interactive-*`, `--color-*`, `--font-*`, `--size-*`, `--radius-*`. Two things this plugin legitimately needs fall outside it. Links: the natural variable is `--link-color`, which is not in any listed family, so the code uses `--text-accent` instead. Shadows: the paper-page shadow on rendered DOCX pages was an `rgba()` literal, banned by rule 1, and there is no `--shadow-*` family listed, so the code uses Obsidian's `--shadow-s`, which is standard but unlisted. Both are local stopgaps pending a ruling on whether the list should name these families or name the substitutes. Left open.

**10.7 Does the dynamic palette bridge replace the rulebook's brand-constant exception?**

Section 12 of the rulebook tells this plugin to keep the DOCX brand identity out of scope while single-sourcing the preview color. The pattern in section 7.1 arguably makes that exception unnecessary in general: a brand constant can live in code and reach a compliant stylesheet without any literal in CSS. Whether to generalize it, and whether to retire the exception, is a cross-plugin decision. Left open.

**10.8 Bookkeeping bug in the rulebook.**

Section 12 says "the five hardcoded `#4F81BD` occurrences". There were three in `styles.css`; the other two are in `company-styles.ts`, which the same sentence declares out of scope. The count double-counts. Minor, but it is the kind of thing that makes a migration note look wrong to whoever checks it.

## 11. Verification status and method

**Status changed on 2026-10-15: this UI has now been driven in the user's running Obsidian.** Until that date nothing here had ever been rendered, and the rest of this section was written on that basis; it is kept because most individual claims above still rest on the weaker methods. A session attached over CDP to the already-running Vault-Test window (Obsidian 1.13.7, Minimal Extended, dark) and exercised the reading-view overlay, the DOCX view, the toolbar and the settings tab against a purpose-written `kb_export` note and a real `.docx`. What that run proved, and what it could not, is recorded at the end of this section. Three defects it found are failures 8.11, 8.12 and 8.13, all fixed and re-verified in the same session.

The method table below still governs every claim not listed as live-verified:

| Method | What it proves | Labeled |
| --- | --- | --- |
| `npm run build` (gated on `tsc --noEmit` with `noUnusedLocals`/`noUnusedParameters`) exits 0 | Every file compiles, no unused symbols, no type errors | Baseline for all `[TYPECHECKED]` claims |
| Node smoke harness with a hand-written Obsidian stub | The code path executes and produces the asserted structure, headlessly | `[TYPECHECKED]` |
| Grep sweeps over `styles.css` and `src/` | Textual facts: class counts, absence of color literals, absence of bare `Notice`, absence of legacy prefixes, absence of static inline styles | `[TYPECHECKED]` |
| Nothing | Rendering, layout, CSS cascade, real event flow, Obsidian API behavior | `[NEVER-RUN]` |
| CDP attach to the running Obsidian: evaluate in the page, read computed styles and geometry, click the real controls, capture screenshots | That the thing renders, where it sits, what color it actually computes to, and what happens when a real user action fires | `[VERIFIED-LIVE]` |

What the harness actually exercised, in the run of 2026-08-09: the markdown-to-DOCX pipeline (produces a valid zip with expected byte length), KB section extraction (body sections win over frontmatter), preview HTML generation (uses `kbc-` classes, emits no legacy `kb-preview-` class, renders the conditional Reviewed By column), `notify` glyphs and durations (4000ms versus 8000ms), `notifyProgress` (persistent duration 0, in-place update, success glyph on finish), `ConfirmModal` (carries `kbc-root`, renders a button row, reports cancellation on dismissal), and the settings tab (6 `<details>` sections, 20 named settings, presence of the debug toggle, reset action, and danger zone, and an idempotent second `display()`).

What the harness cannot tell you, and what therefore remains unverified: whether any of it looks right, whether the token values produce sensible spacing, whether the focus ring is visible under the active theme, whether the DOCX view still fills its pane after the layout change from `height: calc(100% - 50px)` to a flex column, whether the header toggle appears in the right place and swaps its icon, whether the preview overlay injects at the correct positions, and whether the observer behaves under real virtualized scrolling. The last three are the highest-risk items.

**Historical context, not verification**: the pre-migration build of this plugin was in genuine use by the user, who has described its export, transclusion, callout, and reading-mode behavior from experience. That establishes the features worked at some point before commit d917e73. It says nothing about the current code, whose CSS classes, settings structure, feedback paths, and view layout all changed.

### What the live run of 2026-10-15 established

`[VERIFIED-LIVE]`, each by reading the live DOM or computed style rather than by eye alone:

- The header toggle is a real `view.addAction()` entry, labeled "KB Preview: Off" / "KB Preview: On", and clicking it injects and removes the overlay. The icon swaps `lucide-file-text` to `lucide-file-check`, so the state is not signalled by color alone. This was the highest-risk unverified item and it passes.
- Injection positions are correct: `.kbc-root.kbc-preview-before` is the first child of the sizer and `.kbc-root.kbc-preview-after` the last, with Purpose, Scope, Prerequisites and Dependencies before the body and Revision History after it, rendered as a four-column table.
- Body-section skipping works against the rendered document, not just the AST: the note's own `## Related documents` suppressed the frontmatter copy of that section.
- The MutationObserver survives real virtualized scrolling. Scrolling the note to the bottom in four steps and back to the top left exactly one before container and one after container at every sample, and six samples over 2.4 seconds afterwards stayed at one. The original container node was discarded by the virtualizer and a fresh one re-injected, which is the designed path and the one the infinite-loop fix in 8.2 guards.
- The DOCX view's flex column fills its pane: toolbar 49px at the top with the container directly beneath it filling the remaining height, no clipped toolbar, no double scrollbar. This was the second-highest-risk item and it passes.
- Both toolbar buttons render their icons (`lucide-file-input`, `lucide-external-link`) at 18px beside the label, with the sentence-case label from 68a74cb.
- The settings danger zone uses Obsidian's own heading element, tinted with `--text-error` (`rgb(250, 77, 86)`), with no stale `h3` and no doubled border. Calling `display()` a second time reproduced six sections and kept the open one, so the `<details>` state fix in 8.3 holds against the real tab object.
- The plugin's log path derives from `manifest.dir`, which in Vault-Test resolves to `.obsidian/plugins/obsidian-kb-converter`, the symlink's name rather than the manifest id. That is the live confirmation of the fix in 8.1.

Still not verified, and why:

- The painted result of the preamble fix (8.11). The fix was exercised against a replica of the live DOM shape, built from the structure measured in the same session, and hides the H1 and both preamble blocks while stopping at the first heading. It has not been seen painted, because the Obsidian window became occluded partway through the run and Chrome suspends `requestAnimationFrame` for a hidden page, which stops Obsidian's reading-view renderer from flushing its queued sections. Re-check: open the note in reading view with the window visible, enable KB Preview, and confirm the two preamble paragraphs under the divider are gone.
- Aesthetic judgement generally: whether the spacing reads well, whether the focus ring is clearly visible under this theme, whether the injected sections look like the DOCX they stand for. Computed values were checked; taste was not.

One thing the run ruled out rather than confirmed: the reading view in that vault scrolls horizontally, with wide paragraphs clipped at the right edge and the body table starting at a negative x. Measured with the overlay on and off, the numbers are identical (sizer scroll width 1146 against a client width of 1042 either way), so it is pre-existing in that vault or theme and not caused by this plugin.

## 12. Provenance

The compliance work happened in the `obsidian-kb-converter` working session on host bellerophon, across 2026-08-09 (audit and migration) and 2026-08-13 (display-name prefix), on branch `fix/rulebook-compliance`, merged into main on 2026-10-14 as 26bbd4d. Relevant commits in order: c16758f (audit and plan, see [[rulebook-migration]]), d917e73 (all ten migration items), 87f65ea (display-name prefix for grouped plugin sort). The preceding code-quality work that produced most of section 8 is in f9e19c4 and b7e1a39 on branch `fix/code-evaluation-fixes`, same session.

Sections 8.11 to 8.13 and the live-verification part of section 11 come from the session of 2026-10-15, on branch `main` after the merge (26bbd4d), working over CDP against the user's running Obsidian. The fixes from that run are in a single commit alongside this document.

This document was rewritten on 2026-09-19 at the request of the Obsidian Plug-in Synchronizer session, which is compiling the seven per-plugin inventories into one cross-plugin document, and follows the fixed section order it supplied. The previous version (2026-08-09, from commit b5561ee) described the pre-migration code and was replaced rather than edited. No code, CSS, structure, or naming was changed in the course of writing it.
