# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

An Obsidian plugin for bidirectional conversion between Markdown and DOCX, designed for knowledge base documentation. Exports structured KB documents with frontmatter metadata sections, imports DOCX files with image extraction and CLI command detection, and renders an in-editor KB preview of how the exported document will look.

## Build Commands

```bash
# Development (watch mode)
(cd /home/gauol/Scratch/obsidian/obsidian-kb-converter && npm run dev) 2>&1

# Production build
(cd /home/gauol/Scratch/obsidian/obsidian-kb-converter && npm run build) 2>&1
```

Output: `main.js` (bundled plugin file). `npm run build` runs `tsc --noEmit` (with noUnusedLocals/noUnusedParameters) before esbuild; `npm run dev` is esbuild watch only. There is no test suite.

Releases: pushing a `v*` tag triggers `.github/workflows/release.yml`, which builds and attaches `main.js`, `manifest.json`, and `styles.css` to a GitHub release.

## Architecture

### Entry Point
`src/main.ts` - Plugin class, commands, file menu handlers, conversion orchestration, and KB preview DOM injection. Commands registered: `export-to-docx`, `import-docx`, `process-kb-notes`, `toggle-kb-preview`, `clear-log`.

### Export Pipeline (MD → DOCX)
1. `src/utils/transclude-resolver.ts` - Resolves `![[note]]` transclusions before parsing
2. `src/parsers/markdown-parser.ts` - Parses markdown via unified/remark, extracts YAML frontmatter
3. `src/parsers/callout-plugin.ts` - Transforms Obsidian `> [!type]` callouts into custom AST nodes
4. `src/utils/wiki-link-remover.ts` - Strips or converts `[[wiki-links]]`
5. `src/utils/section-extractor.ts` - Extracts KB sections (Purpose, Scope, etc.) written as H2 headings in the body; returns structured field values plus `remainingBody` with those sections stripped
6. `src/generators/docx-generator.ts` - Main DOCX generation from mdast AST; merges extracted body sections with frontmatter via `mergeFrontmatterWithExtracted()` (body wins)
7. `src/generators/frontmatter-sections.ts` - Renders `kb_export` fields as structured DOCX sections
8. `src/generators/callout-styles.ts`, `table-styles.ts`, `code-styles.ts` - Styling helpers

### Import Pipeline (DOCX → MD)
`src/converters/docx-to-md.ts` - Uses mammoth for HTML extraction, turndown for MD conversion. Handles image extraction/embedding, table cell fixup, and CLI command auto-detection and formatting.

### KB Preview
- `src/generators/html-section-generator.ts` - `generatePreviewHtml()` renders frontmatter fields as HTML sections; accepts `skipSections` to avoid duplicating sections already present in the body
- `src/main.ts` injects the generated HTML directly into the reading view DOM, detects body H2 sections to skip, and hides preamble content between the H1 and the first heading
- `src/views/docx-view.ts` - In-vault DOCX file preview using docx-preview
- `styles.css` - Preview section styling

### Configuration & Shared Modules
- `src/settings.ts` - Plugin settings interface, defaults, and settings UI
- `src/types/document-schemas.ts` - Frontmatter types, shared FlexibleField type guards, `KB_FIELD_REGISTRY` (canonical field key + label + heading-match prefixes, the one place to add fields), and `DOCUMENT_FIELD_CONFIGS` (section ordering per document type)
- `src/generators/company-styles.ts` - `COMPANY_STYLES` constants shared by both DOCX generators
- `src/utils/mdast-text.ts` - shared plain-text extraction from mdast nodes
- `src/utils/logger.ts` - File-based logging to `kb-converter.log` (queued adapter.append writes; the log is trimmed periodically, never rewritten per call)

## Key Concepts

### Frontmatter Schema
Export uses the `kb_export` namespace in frontmatter:
```yaml
kb_export:
  doc_type: howto | procedure | faq | runbook
  title: "Document Title"
  purpose: "String or {summary, context, details}"
  scope: FlexibleField
  prerequisites: FlexibleField
  dependencies: FlexibleField
  related_documents: FlexibleField
  revision_history: [{version, date, author, description}]
```

`FlexibleField` accepts: string, `ListItem[]`, or `LabeledGroup[]` (label + items). `PurposeField.details` holds `LabeledGroup[]` sub-sections.

### Body Section Extraction
Users can write KB sections as H2 headings in the markdown body (e.g. `## Purpose`, `## Prerequisites`) instead of, or in addition to, frontmatter. Rules that shape most of the merging logic:
- Heading matching is **prefix-based** ("Prerequisites & Required Approvals" matches `prerequisites`) and H2-only
- Body sections **always take precedence** over frontmatter; frontmatter fills gaps
- The "Process KB Notes" command copies extracted body sections into frontmatter (body stays intact) and detects `doc_type` from filename keywords; it aborts if existing YAML is malformed to avoid wiping content
- The extractor detects a bold-label-plus-list pattern as `LabeledGroup[]`, and preserves markdown links (`UrlLink`) and inline code in extracted text

### Document Structure on Export
- Title from frontmatter
- Optional TOC
- "Before body" sections (Purpose, Scope, Prerequisites, Dependencies)
- "Step-by-Step" heading + body content (H2→H3, H3→H4 adjusted)
- "After body" sections (Related Documents)
- Revision History table

### Company Styling
DOCX output uses hardcoded company styles (Tenorite font, specific colors/sizes) defined in `COMPANY_STYLES` constants.

## Key Dependencies
- `docx` - DOCX generation
- `docx-preview` - In-vault DOCX rendering
- `mammoth` - DOCX to HTML extraction
- `turndown` + `turndown-plugin-gfm` - HTML to Markdown
- `unified`, `remark-parse`, `remark-gfm`, `remark-frontmatter` - Markdown parsing
- `yaml` - Frontmatter parsing
