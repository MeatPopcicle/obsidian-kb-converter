/**
 * This plugin's icons: a Nerd Font glyph (UI rulebook rule 8), the Obsidian
 * icon that stands in when the Nerd Font switch is off, and a plain-text
 * marker for the case where that icon does not resolve either. The switch is
 * Appearance > Icons (settings.nerdFontIcons), on by default.
 *
 * Six sites, which is all of them: the DOCX view's two toolbar buttons, that
 * view's inline error box, the KB Preview toggle in the reading view header
 * (two states), and the Export and Convert entries in a file's context menu.
 * Notice icons are not here: they come with the shared notify module.
 *
 * Every glyph is written as an escape, never as a raw private-use character,
 * because editors silently drop those bytes. All of them sit in the stable
 * classic range U+F000 to U+F2FF.
 *
 * Lucide names are lists, newest name first: Lucide renames icons, and which
 * name Obsidian answers to depends on its bundled copy (see src/icon.ts).
 */
import type { IconDef } from './icon';

const def = (glyph: string, lucide: string[], text: string): IconDef => ({ glyph, lucide, text });

export const GLYPHS = {
	/** Export to DOCX: markdown leaving the vault. */
	export: def('\uf093', ['file-output', 'upload'], 'DOCX'),
	/** Convert to Markdown: a DOCX coming in. */
	import: def('\uf019', ['file-input', 'download'], 'MD'),
	/** Open the DOCX in the system application. */
	external: def('\uf08e', ['external-link'], 'Open'),
	/** The inline error box in the DOCX view. */
	warn: def('\uf071', ['triangle-alert', 'alert-triangle'], '!'),
	/** KB Preview toggle, on. */
	previewOn: def('\uf14a', ['file-check', 'check-square'], 'KB on'),
	/** KB Preview toggle, off. */
	previewOff: def('\uf0f6', ['file-text'], 'KB off'),
	/** A folding settings section's header. */
	chevron: def('\uf054', ['chevron-right'], '>'),
} as const;
