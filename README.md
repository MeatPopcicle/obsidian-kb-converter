# KB Converter

An Obsidian plugin for bidirectional conversion between Markdown and Microsoft Word (DOCX), built for knowledge base documentation. Write KB articles (how-tos, procedures, runbooks, FAQs) in Obsidian, export them as professionally styled Word documents, and import existing DOCX documentation back into your vault.

## Features

### Export: Markdown to DOCX

- **Structured KB documents from frontmatter.** A `kb_export` block in frontmatter (title, purpose, scope, prerequisites, dependencies, related documents, revision history) renders as formal document sections: metadata sections before the body, a "Step-by-Step" heading, your note content with headings demoted one level, then Related Documents and a Revision History table.
- **Body-authored sections.** Sections can also be written as plain H2 headings in the note body (`## Purpose`, `## Scope`, even loose matches like "Prerequisites & Required Approvals"). Body sections take precedence over frontmatter; frontmatter fills the gaps.
- **Transclusion resolution.** `![[note]]` and `![[note#section]]` embeds are inlined recursively (with cycle detection) so the exported document is self-contained.
- **Callout formatting.** Obsidian callouts (`> [!note]`, `[!tip]`, `[!warning]`, `[!danger]`, `[!info]`, `[!question]`) become colored, bordered boxes, including lists and code blocks inside the callout. Colors are configurable per type.
- **Images.** Vault image embeds (`![[screenshot.png]]`, with optional `|width`) and standard markdown images are embedded at their natural aspect ratio.
- **Rich text.** External links become real hyperlinks, strikethrough and inline code are preserved, tables and fenced code blocks are styled, and an optional Table of Contents can be inserted after the title.
- **Wiki-link handling.** `[[links]]` are removed or converted to plain text (configurable).

### Import: DOCX to Markdown

- Convert DOCX files via a file picker or by right-clicking a `.docx` in the vault.
- **Image extraction** with configurable destination (subfolder, same folder, or custom path, with optional per-document subfolder) and link format (wikilink or markdown), or embed as base64, or ignore.
- **CLI command detection.** Shell commands in the imported text are recognized and wrapped in inline code or fenced code blocks.
- Optional **source callout** noting the original DOCX, optional delete-source-after-conversion, and optional **template auto-apply** keyed on filename keywords (How-To, Procedure, Runbook).

### KB Preview (reading mode)

Files with `kb_export` frontmatter get a toggle button in the view header (and a "Toggle KB Preview mode" command). When enabled, reading mode shows the same structured sections the DOCX export would produce. Sections that already exist in the body are not duplicated, and preamble content between the H1 and the first heading is hidden.

### In-vault DOCX viewer

Clicking a `.docx` file in the vault opens a rendered preview with buttons to convert it to Markdown or open it in the system's default application.

### Process KB Notes command

Copies KB sections written in the body into the `kb_export` frontmatter (the body stays intact), detects the document type from the filename, and refuses to run if the existing YAML is malformed so nothing is lost.

## Frontmatter schema

```yaml
kb_export:
  doc_type: howto | procedure | faq | runbook
  title: "Document Title"
  purpose: "String, list, labeled groups, or {summary, details}"
  scope: ...
  prerequisites: ...
  dependencies: ...
  related_documents:
    - title: "External doc"
      url: "https://example.com"
  revision_history:
    - version: "1.0"
      date: "2026-07-02"
      author: "Author Name"
      reviewed_by: "Reviewer"      # optional
      description: "Initial version"
```

Every content field accepts a plain string, a list of items (strings or `{title, url}` links), labeled groups (`{label, items}`), or a summary paragraph plus labeled groups.

## Commands

| Command | Action |
| --- | --- |
| Export current note to DOCX | Convert the active note (also in the file context menu) |
| Import DOCX file to Markdown | Pick a DOCX file to convert into the vault |
| Process KB Notes | Extract body sections into `kb_export` frontmatter |
| Toggle KB Preview mode | Show/hide structured sections in reading mode |
| Clear KB Converter log file | Reset the plugin log |

## Settings notes

Settings are stored by Obsidian in the plugin's `data.json`. This repository is symlinked into more than one vault (Vault-Ahead and Vault-Test), and those vaults therefore **share a single `data.json`**: changing a setting in one vault changes it in the other. Keep that in mind when testing settings changes.

The DOCX styling values (callout colors, code block styling, table styling) have no controls in the settings tab and are edited directly in `data.json`. The table style also drives the KB Preview revision-history table, so the preview reflects what the exported document will look like.

Destructive actions are always confirmed: overwriting an existing file on export or import, deleting the source DOCX after conversion, clearing the log, and resetting settings to defaults. There is no preference to turn confirmation off.

## Development

```bash
npm install
npm run dev     # watch mode
npm run build   # typecheck (tsc --noEmit) + production bundle to main.js
```

Releases are built by GitHub Actions when a `v*` tag is pushed (`main.js`, `manifest.json`, `styles.css` attached to the release).

The plugin logs to `kb-converter.log` inside its own plugin folder in the vault; the log is capped at a few thousand lines automatically. Info, warning, and error lines are always written; debug detail is off by default and enabled with the "Debug logging" setting under Advanced.

UI code follows the cross-plugin UI rulebook: shared `notify`/`notifyProgress` feedback (`src/notify.ts`), shared confirmation modals (`src/modals.ts`), design tokens declared on the `kbc-root` container class, and a single `kbc-` CSS prefix. Both shared modules are copied from `obsidian-ui-kit-demo` and move to `obsidian-core-utilities` when the shared kit lands there. See `docs/rulebook-migration.md` for the audit that drove this.
