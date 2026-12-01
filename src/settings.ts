import { App, PluginSettingTab } from 'obsidian';
import KBConverterPlugin from './main';
import { ConfirmModal } from './modals';
import { notify } from './notify';
import { drawIcon } from './icon';
import { GLYPHS } from './glyphs';
import { PathSuggest } from './pathSuggest';
import {
	StSection,
	stSection,
	stGrid,
	stField,
	stSegmented,
	stSwitchLabeled,
	stText,
	stLive,
	stDependents,
	StLive
} from './settingsControls';

/**
 * The three template fields hold a filename, not a path: the suggestions are limited to the
 * template folder and a pick fills the basename alone, so the stored value stays what the
 * importer joins onto that folder.
 */
class TemplateNameSuggest extends PathSuggest {
	constructor(app: App, input: HTMLInputElement, base: () => string) {
		super(app, input, 'file', () => [base()]);
	}

	selectSuggestion(value: string): void {
		super.selectSuggestion(value.slice(value.lastIndexOf('/') + 1));
	}
}

export interface CalloutStyle {
	background: string;  // Hex color without #
	border: string;      // Hex color without #
	leftBorderWidth: number;  // In half-points (12 = 1.5pt)
}

export interface CodeBlockStyle {
	background: string;
	borderColor: string;
	fontName: string;
	fontSize: number;
}

export interface TableStyle {
	headerBackground: string;
	headerTextColor: string;
	borderColor: string;
}

/** The callout types this plugin styles on export, and the only ones it writes. */
export const SOURCE_CALLOUT_TYPES = ['note', 'info', 'tip', 'warning', 'danger', 'question'] as const;
export type SourceCalloutType = typeof SOURCE_CALLOUT_TYPES[number];

export interface ImportSettings {
	// Image handling mode
	imageHandling: 'extract' | 'embed' | 'ignore';
	// Where to put extracted images (only used when imageHandling is 'extract')
	assetsLocation: 'subfolder' | 'same' | 'custom';
	// Custom assets folder path (relative to vault root)
	customAssetsPath: string;
	// Folder name for assets (used with 'subfolder' option)
	assetsFolderName: string;
	// Whether to create a subfolder per document
	createDocumentSubfolder: boolean;
	// Image link format in markdown
	imageLinkFormat: 'wikilink' | 'markdown-relative' | 'markdown-absolute';
	// Delete source DOCX after conversion
	deleteSourceAfterConversion: boolean;

	// Source callout settings. The type was free text until 2026-11-25, which let a
	// callout Obsidian does not render be typed in with no validation anywhere; it is
	// now the closed set the exporter styles, and loadSettings migrates a stray value.
	insertSourceCallout: boolean;
	sourceCalloutType: SourceCalloutType;
	sourceCalloutTitle: string;

	// Template auto-apply settings
	autoApplyTemplate: boolean;
	templateBasePath: string;
	templateNames: {
		howto: string;
		procedure: string;
		runbook: string;
	};
}

export interface FrontmatterExportSettings {
	enabled: boolean;
	stripDuplicateHeader: boolean;
	generateTableOfContents: boolean;
}

export interface KBPreviewSettings {
	defaultEnabled: boolean;  // Start with KB Preview on by default for files with kb_export
}

export interface KBConverterSettings {
	// Output preferences (export)
	outputDirectory: 'same' | 'custom';
	customOutputPath: string;

	// Import preferences
	importSettings: ImportSettings;

	// Frontmatter export settings
	frontmatterExport: FrontmatterExportSettings;

	// KB Preview settings
	kbPreview: KBPreviewSettings;

	// Callout styling
	calloutStyles: {
		[type: string]: CalloutStyle;
	};

	// Code block styling
	codeBlockStyle: CodeBlockStyle;

	// Table styling
	tableStyle: TableStyle;

	// Wiki-link handling
	wikiLinkBehavior: 'remove' | 'convert-to-text';

	// Write debug-level detail to the plugin log
	debugLogging: boolean;

	// Draw the plugin's icons as Nerd Font glyphs (rule 8); off falls back to
	// Obsidian's own icons, and then to short text labels
	nerdFontIcons: boolean;

	// Which settings sections are folded shut. Absent means open, so a tab that has
	// never been folded opens with all of them open (user ruling 2026-11-24), and a
	// fold survives the plugin being rebuilt.
	settingsFolds: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: KBConverterSettings = {
	outputDirectory: 'same',
	customOutputPath: '',

	importSettings: {
		imageHandling: 'extract',
		assetsLocation: 'subfolder',
		customAssetsPath: 'attachments',
		assetsFolderName: '_assets',
		createDocumentSubfolder: true,
		imageLinkFormat: 'wikilink',
		deleteSourceAfterConversion: false,

		// Source callout
		insertSourceCallout: true,
		sourceCalloutType: 'note',
		sourceCalloutTitle: 'Source Document',

		// Template auto-apply
		autoApplyTemplate: false,
		templateBasePath: '000 Workings/20 Templates/22 Professional/22.10 AMS Documentation',
		templateNames: {
			howto: 'TPL - How-To.md',
			procedure: 'TPL - Procedure.md',
			runbook: 'TPL - Runbook.md'
		}
	},

	frontmatterExport: {
		enabled: true,
		stripDuplicateHeader: true,
		generateTableOfContents: false
	},

	kbPreview: {
		defaultEnabled: false
	},

	calloutStyles: {
		note: {
			background: 'E8F4FD',
			border: '4A90E2',
			leftBorderWidth: 12
		},
		tip: {
			background: 'E8F5E9',
			border: '4CAF50',
			leftBorderWidth: 12
		},
		warning: {
			background: 'FFF3E0',
			border: 'FF9800',
			leftBorderWidth: 12
		},
		danger: {
			background: 'FFEBEE',
			border: 'F44336',
			leftBorderWidth: 12
		},
		info: {
			background: 'E1F5FE',
			border: '00BCD4',
			leftBorderWidth: 12
		},
		question: {
			background: 'F3E5F5',
			border: '9C27B0',
			leftBorderWidth: 12
		}
	},

	codeBlockStyle: {
		background: 'F5F5F5',
		borderColor: 'CCCCCC',
		fontName: 'Consolas',  // Company template uses Consolas
		fontSize: 9            // 9pt for code blocks
	},

	tableStyle: {
		headerBackground: '404040',
		headerTextColor: 'FFFFFF',
		borderColor: '000000'
	},

	wikiLinkBehavior: 'remove',

	debugLogging: false,

	nerdFontIcons: true,

	settingsFolds: {}
};

/** How many stored values a reset would put back, counted from the defaults so the confirm cannot go stale. */
export function countStoredSettings(value: unknown = DEFAULT_SETTINGS): number {
	if (value !== null && typeof value === 'object') {
		let total = 0;
		for (const nested of Object.values(value as Record<string, unknown>)) {
			total += countStoredSettings(nested);
		}
		return total;
	}
	return 1;
}

/** The document the consequence lines describe. Nothing is read or written; the paths are worked out from the real functions. */
const EXAMPLE_DOC = 'Headnode Failover Drill';
const EXAMPLE_FOLDER = '000 Workings';

/**
 * The settings tab, in the tile grammar of UI rulebook rule 4 ("The settings
 * look", standard since 2026-11-23). The controls come from src/settingsControls.ts
 * and the styles from the kbc-set block of styles.css, both copied from the shared
 * kit seed; this file only says which settings exist and what they do.
 *
 * Nothing here rebuilds the page on a change: a control updates itself and the
 * lines that depend on it, so a change never costs keyboard focus or scroll
 * position. No member named `icon` may be added to this class: Obsidian reads
 * that name itself and the whole tab silently disappears.
 */
export class KBConverterSettingTab extends PluginSettingTab {
	plugin: KBConverterPlugin;

	// Section chevrons, redrawn in place when the Nerd Font switch changes
	private chevrons: HTMLElement[] = [];

	constructor(app: App, plugin: KBConverterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private get nerd(): boolean {
		return this.plugin.settings.nerdFontIcons;
	}

	private save(): void {
		void this.plugin.saveSettings();
	}

	/** A folding section whose header carries a short summary of what it is set to, never a count. */
	private sec(title: string, summary: () => string): StSection {
		const folds = this.plugin.settings.settingsFolds;
		return stSection(this.containerEl, title, {
			open: folds[title] !== false,
			summary,
			onToggle: (open: boolean) => {
				folds[title] = open;
				this.save();
			},
			chevron: (el: HTMLElement) => {
				this.chevrons.push(el);
				drawIcon(el, GLYPHS.chevron, this.nerd);
			}
		});
	}

	/** A text field with its live line and description, grouped so the group dims as one. */
	private textTile(grid: HTMLElement, label: string, input: HTMLInputElement, desc: string, live?: StLive): HTMLElement {
		const item = createDiv({ cls: 'kbc-set-item' });
		input.setAttribute('aria-label', label);
		item.appendChild(input);
		if (live) item.appendChild(live.el);
		item.createEl('p', { cls: 'kbc-set-desc', text: desc });
		stField(grid, label, item);
		return item;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('kbc-root');
		containerEl.addClass('kbc-set');
		this.chevrons = [];

		const settings = this.plugin.settings;
		const imp = settings.importSettings;

		// ---------- Export to DOCX ----------
		const exportSec = this.sec('Export to DOCX', () => {
			const custom = settings.outputDirectory === 'custom';
			const where = custom ? (settings.customOutputPath.trim() || 'custom folder, unset') : 'the note’s folder';
			return `to ${where}${settings.frontmatterExport.enabled ? ', frontmatter sections' : ', body only'}`;
		});
		const exportGrid = stGrid(exportSec.body);

		stField(
			exportGrid,
			'Output directory',
			stSegmented<'same' | 'custom'>(
				[['same', 'Note’s folder'], ['custom', 'Custom folder']],
				settings.outputDirectory,
				(v) => {
					settings.outputDirectory = v;
					this.save();
					refreshExport();
				}
			),
			{ desc: 'Where an exported DOCX is written.' }
		);

		const outLive = stLive();
		const outPath = stText(settings.customOutputPath, '90 Exports/DOCX', (v) => {
			settings.customOutputPath = v;
			this.save();
			refreshExport();
		}, { mono: true, onInput: () => refreshExport() });
		new PathSuggest(this.app, outPath, 'folder');
		const outItem = this.textTile(
			exportGrid,
			'Custom output path',
			outPath,
			'Relative to the vault root. Created on first export if it does not exist.',
			outLive
		);

		// The one real fault on this page: a custom folder with no path. The export
		// requires both (main.ts:813), so an empty path silently writes beside the
		// note instead, which is the behaviour the red line names.
		const refreshExport = (): void => {
			const custom = settings.outputDirectory === 'custom';
			stDependents([outItem], custom);
			if (!custom) {
				outPath.removeClass('is-fault');
				outLive.set('used only with a custom folder');
			} else {
				const empty = outPath.value.trim() === '';
				outPath.toggleClass('is-fault', empty);
				outLive.set(
					empty ? 'required: with no path, the export goes to the note’s folder' : `exports land in ${outPath.value.trim()}`,
					empty
				);
			}
			exportSec.refresh();
		};

		stField(
			exportGrid,
			'Wiki-link handling',
			stSegmented<'remove' | 'convert-to-text'>(
				[['remove', 'Remove'], ['convert-to-text', 'Convert to text']],
				settings.wikiLinkBehavior,
				(v) => {
					settings.wikiLinkBehavior = v;
					this.save();
				}
			),
			{ desc: 'What becomes of [[wiki-links]], which a DOCX cannot carry.' }
		);

		stField(exportGrid, 'Document structure', [
			stSwitchLabeled(
				'Render kb_export frontmatter as structured sections',
				settings.frontmatterExport.enabled,
				(v) => {
					settings.frontmatterExport.enabled = v;
					this.save();
					exportSec.refresh();
				},
				'Purpose, Scope, Prerequisites, Dependencies and Related documents, for the fields not already written as H2 sections in the body.'
			),
			stSwitchLabeled(
				'Strip the first H1 from the body',
				settings.frontmatterExport.stripDuplicateHeader,
				(v) => {
					settings.frontmatterExport.stripDuplicateHeader = v;
					this.save();
				},
				'Applies when the title comes from frontmatter, so the document does not carry it twice.'
			),
			stSwitchLabeled(
				'Insert a table of contents after the title',
				settings.frontmatterExport.generateTableOfContents,
				(v) => {
					settings.frontmatterExport.generateTableOfContents = v;
					this.save();
				},
				'Word builds the page numbers when the document is first opened.'
			)
		]);

		// ---------- KB Preview ----------
		const previewSec = this.sec('KB Preview', () => (settings.kbPreview.defaultEnabled ? 'on by default' : 'off by default'));
		const previewGrid = stGrid(previewSec.body);
		stField(
			previewGrid,
			'Default state',
			stSwitchLabeled(
				'Turn KB Preview on automatically for notes with kb_export frontmatter',
				settings.kbPreview.defaultEnabled,
				(v) => {
					settings.kbPreview.defaultEnabled = v;
					this.save();
					previewSec.refresh();
				},
				'The per-note toggle stays in the reading view header either way.'
			),
			{ full: true }
		);

		// ---------- Import: images ----------
		const imageSec = this.sec('Import: images', () => {
			if (imp.imageHandling === 'embed') return 'embed as base64';
			if (imp.imageHandling === 'ignore') return 'images dropped';
			if (imp.assetsLocation === 'same') return 'extract to the note’s folder';
			if (imp.assetsLocation === 'custom') return `extract to ${imp.customAssetsPath.trim() || 'the vault root'}`;
			return `extract to ${imp.assetsFolderName.trim() || 'the vault root'}`;
		});
		const imageGrid = stGrid(imageSec.body);

		stField(
			imageGrid,
			'Image handling',
			stSegmented<'extract' | 'embed' | 'ignore'>(
				[['extract', 'Extract'], ['embed', 'Embed'], ['ignore', 'Ignore']],
				imp.imageHandling,
				(v) => {
					imp.imageHandling = v;
					this.save();
					refreshImages();
				}
			),
			{ desc: 'Images inside the DOCX are written into the vault, inlined as base64, or dropped.' }
		);

		const locItem = createDiv({ cls: 'kbc-set-item' });
		locItem.appendChild(
			stSegmented<'subfolder' | 'same' | 'custom'>(
				[['subfolder', 'Subfolder'], ['same', 'Note’s folder'], ['custom', 'Custom']],
				imp.assetsLocation,
				(v) => {
					imp.assetsLocation = v;
					this.save();
					refreshImages();
				}
			)
		);
		locItem.createEl('p', { cls: 'kbc-set-desc', text: 'Where extracted images are written.' });
		stField(imageGrid, 'Assets location', locItem);

		const assetName = stText(imp.assetsFolderName, '_assets', (v) => {
			imp.assetsFolderName = v || '_assets';
			assetName.value = imp.assetsFolderName;
			this.save();
			refreshImages();
		}, { mono: true, onInput: () => refreshImages() });
		const assetNameItem = this.textTile(
			imageGrid,
			'Assets folder name',
			assetName,
			'Used when the location is a subfolder beside the note.'
		);

		const assetPath = stText(imp.customAssetsPath, 'attachments', (v) => {
			imp.customAssetsPath = v;
			this.save();
			refreshImages();
		}, { mono: true, onInput: () => refreshImages() });
		new PathSuggest(this.app, assetPath, 'folder');
		const assetPathItem = this.textTile(
			imageGrid,
			'Custom assets path',
			assetPath,
			'Relative to the vault root. Used when the location is custom.'
		);

		const subItem = stSwitchLabeled(
			'Give each converted document its own image subfolder',
			imp.createDocumentSubfolder,
			(v) => {
				imp.createDocumentSubfolder = v;
				this.save();
				refreshImages();
			},
			`Where the first image of a conversion would land, for a document named “${EXAMPLE_DOC}” in ${EXAMPLE_FOLDER}:`
		);
		const pathLive = stLive();
		stField(imageGrid, 'Image placement', [subItem, pathLive.el], { full: true });

		const linkItem = createDiv({ cls: 'kbc-set-item' });
		linkItem.appendChild(
			stSegmented<'wikilink' | 'markdown-relative' | 'markdown-absolute'>(
				[['wikilink', 'Wikilink'], ['markdown-relative', 'Markdown, relative'], ['markdown-absolute', 'Markdown, absolute']],
				imp.imageLinkFormat,
				(v) => {
					imp.imageLinkFormat = v;
					this.save();
					refreshImages();
				}
			)
		);
		linkItem.createEl('p', { cls: 'kbc-set-desc', text: 'How the converted markdown refers to each extracted image:' });
		const linkLive = stLive();
		stField(imageGrid, 'Image link format', [linkItem, linkLive.el], { full: true });

		// The two lines come from the conversion's own functions, so they cannot
		// drift from where the images actually go.
		const refreshImages = (): void => {
			const extracting = imp.imageHandling === 'extract';
			stDependents([locItem, subItem, linkItem], extracting);
			stDependents([assetNameItem], extracting && imp.assetsLocation === 'subfolder');
			stDependents([assetPathItem], extracting && imp.assetsLocation === 'custom');
			// With the note's own folder there is no subfolder to make: the conversion
			// ignores the switch in that case, so it dims rather than lying.
			stDependents([subItem], extracting && imp.assetsLocation !== 'same');
			if (!extracting) {
				const embed = imp.imageHandling === 'embed';
				pathLive.set(embed ? 'no file written: the image is inlined in the note as base64' : 'no file written: images are dropped');
				linkLive.set(embed ? '![](data:image/png;base64,iVBORw0KGgo…)' : 'no image link');
			} else {
				const folder = this.plugin.computeAssetsFolder(EXAMPLE_DOC, EXAMPLE_FOLDER);
				pathLive.set(folder ? `${folder}/image-1.png` : 'image-1.png');
				linkLive.set(this.plugin.formatImageLink('image-1.png', folder, EXAMPLE_FOLDER));
			}
			imageSec.refresh();
		};

		// ---------- Import: source callout ----------
		const calloutSec = this.sec('Import: source callout', () =>
			imp.insertSourceCallout ? `${imp.sourceCalloutType}: ${imp.sourceCalloutTitle.trim() || 'Source Document'}` : 'no callout'
		);
		const calloutGrid = stGrid(calloutSec.body);

		stField(
			calloutGrid,
			'Source callout',
			stSwitchLabeled(
				'Add a callout naming the DOCX a note was converted from',
				imp.insertSourceCallout,
				(v) => {
					imp.insertSourceCallout = v;
					this.save();
					refreshCallout();
				},
				'Inserted at the top of the converted note.'
			),
			{ full: true }
		);

		const typeItem = createDiv({ cls: 'kbc-set-item' });
		typeItem.appendChild(
			stSegmented<SourceCalloutType>(
				SOURCE_CALLOUT_TYPES.map((t) => [t, t] as [SourceCalloutType, string]),
				imp.sourceCalloutType,
				(v) => {
					imp.sourceCalloutType = v;
					this.save();
					refreshCallout();
				}
			)
		);
		typeItem.createEl('p', {
			cls: 'kbc-set-desc',
			text: 'The six types this plugin styles on export. This was a free text box, which let a callout Obsidian does not render be typed in.'
		});
		stField(calloutGrid, 'Callout type', typeItem);

		const calloutTitle = stText(imp.sourceCalloutTitle, 'Source Document', (v) => {
			imp.sourceCalloutTitle = v || 'Source Document';
			calloutTitle.value = imp.sourceCalloutTitle;
			this.save();
			refreshCallout();
		}, { onInput: () => refreshCallout() });
		const titleItem = this.textTile(calloutGrid, 'Callout title', calloutTitle, 'Shown as the callout heading.');

		const calloutLive = stLive();
		calloutLive.el.addClass('is-pre');
		stField(calloutGrid, 'What gets written', calloutLive.el, {
			full: true,
			desc: `For a conversion of “${EXAMPLE_DOC}.docx” with three extracted images.`
		});

		const refreshCallout = (): void => {
			const on = imp.insertSourceCallout;
			stDependents([typeItem, titleItem], on);
			calloutLive.set(
				on
					? this.plugin.createSourceCallout(EXAMPLE_DOC, EXAMPLE_FOLDER, {
						count: 3,
						path: this.plugin.computeAssetsFolder(EXAMPLE_DOC, EXAMPLE_FOLDER)
					})
					: 'no callout is written'
			);
			calloutSec.refresh();
		};

		// ---------- Import: templates ----------
		const templateSec = this.sec('Import: templates', () => (imp.autoApplyTemplate ? 'on, three templates' : 'off'));
		const templateGrid = stGrid(templateSec.body);

		stField(
			templateGrid,
			'Template auto-apply',
			stSwitchLabeled(
				'Prepend a template chosen from keywords in the filename',
				imp.autoApplyTemplate,
				(v) => {
					imp.autoApplyTemplate = v;
					this.save();
					refreshTemplates();
				},
				'How-To, Procedure and Runbook in a filename select the matching template. Off by default.'
			),
			{ full: true }
		);

		const tplBase = stText(imp.templateBasePath, 'path/to/templates', (v) => {
			imp.templateBasePath = v;
			this.save();
		}, { mono: true });
		new PathSuggest(this.app, tplBase, 'folder');
		const tplBaseItem = this.textTile(templateGrid, 'Template folder', tplBase, 'Relative to the vault root.');
		tplBaseItem.parentElement?.addClass('is-full');

		const card = createDiv({ cls: 'kbc-set-card' });
		stField(templateGrid, 'Template per document type', card, { full: true });
		card.createEl('p', {
			cls: 'kbc-set-desc',
			text: 'The three types the filename detector recognises. A closed set, so the card has no add row and no remove.'
		});
		const rows = card.createDiv({ cls: 'kbc-set-rows' });
		const templateFields: Array<{ key: 'howto' | 'procedure' | 'runbook'; name: string; placeholder: string }> = [
			{ key: 'howto', name: 'How-to', placeholder: 'TPL - How-To.md' },
			{ key: 'procedure', name: 'Procedure', placeholder: 'TPL - Procedure.md' },
			{ key: 'runbook', name: 'Runbook', placeholder: 'TPL - Runbook.md' }
		];
		for (const field of templateFields) {
			const row = rows.createDiv({ cls: 'kbc-set-row' });
			row.createSpan({ cls: 'kbc-set-row-name', text: field.name });
			const input = row.createEl('input', {
				attr: { type: 'text', placeholder: field.placeholder, spellcheck: 'false', 'aria-label': `${field.name} template` }
			});
			input.value = imp.templateNames[field.key];
			new TemplateNameSuggest(this.app, input, () => imp.templateBasePath);
			input.addEventListener('change', () => {
				imp.templateNames[field.key] = input.value.trim();
				this.save();
			});
		}

		const refreshTemplates = (): void => {
			stDependents([tplBaseItem, card], imp.autoApplyTemplate);
			templateSec.refresh();
		};

		// ---------- DOCX styling ----------
		// Read-only: these are the exported Word document's own values, kept in
		// data.json to match the company template, and shown here so the section is
		// not a dead end (user ruling 2026-11-24).
		const stylingSec = this.sec('DOCX styling', () => 'six callout colors, read-only');
		const stylingGrid = stGrid(stylingSec.body);

		const swatches = createDiv({ cls: 'kbc-set-swatches' });
		for (const [name, style] of Object.entries(settings.calloutStyles)) {
			const swatch = swatches.createDiv({ cls: 'kbc-set-swatch' });
			const chip = swatch.createSpan({ cls: 'kbc-set-chip' });
			chip.style.background = `#${style.background}`;
			chip.style.borderLeftColor = `#${style.border}`;
			swatch.createSpan({ text: name });
		}
		stField(stylingGrid, 'Callout colors', swatches, {
			full: true,
			desc: 'Read-only. Stored in data.json, with a 1.5pt left border in the darker color. Matches the company Word template, so these are not edited casually.'
		});

		const code = settings.codeBlockStyle;
		const codeSwatch = createDiv({ cls: 'kbc-set-swatch' });
		const codeChip = codeSwatch.createSpan({ cls: 'kbc-set-chip' });
		codeChip.style.background = `#${code.background}`;
		codeChip.style.borderLeftColor = `#${code.borderColor}`;
		codeSwatch.createSpan({ text: `${code.fontName} ${code.fontSize}pt` });
		stField(stylingGrid, 'Code blocks', codeSwatch, { desc: 'Read-only. Fill, border, font and size.' });

		const table = settings.tableStyle;
		const tableSwatch = createDiv({ cls: 'kbc-set-swatch' });
		const tableChip = tableSwatch.createSpan({ cls: 'kbc-set-chip' });
		tableChip.style.background = `#${table.headerBackground}`;
		tableChip.style.borderLeftColor = `#${table.borderColor}`;
		tableSwatch.createSpan({ text: `header ${table.headerTextColor} on ${table.headerBackground}` });
		stField(stylingGrid, 'Tables', tableSwatch, { desc: 'Read-only. Header fill, header text and border.' });

		// ---------- Appearance ----------
		const appearanceSec = this.sec('Appearance', () => (settings.nerdFontIcons ? 'Nerd Font glyphs' : 'Obsidian icons'));
		const appearanceGrid = stGrid(appearanceSec.body);
		stField(
			appearanceGrid,
			'Icons',
			stSwitchLabeled(
				'Nerd Font glyphs',
				settings.nerdFontIcons,
				(v) => {
					settings.nerdFontIcons = v;
					this.save();
					for (const chev of this.chevrons) drawIcon(chev, GLYPHS.chevron, v);
					this.plugin.refreshIcons();
					appearanceSec.refresh();
				},
				'Draw this plugin’s icons as Nerd Font glyphs: the DOCX view’s Convert and Open buttons, the KB Preview toggle in the reading view header, the Export and Convert entries in a file’s context menu, and the inline error box’s warning icon. Turn off to fall back to Obsidian’s own icons, and to short text labels for any with no close match. Notice icons are not covered: they come with the shared notify module, separately.'
			),
			{ full: true }
		);

		// ---------- Danger ----------
		stSection(containerEl, 'Danger');

		const deleteStrip = containerEl.createDiv({ cls: 'kbc-set-danger' });
		deleteStrip.appendChild(
			stSwitchLabeled(
				'Delete the source DOCX after converting it to Markdown',
				imp.deleteSourceAfterConversion,
				(v) => {
					imp.deleteSourceAfterConversion = v;
					this.save();
				},
				'Off by default. Each deletion is confirmed per file at conversion time, naming the file and what is kept.'
			)
		);

		const resetStrip = containerEl.createDiv({ cls: 'kbc-set-danger' });
		resetStrip.appendChild(
			stSwitchLabeled(
				'Debug logging',
				settings.debugLogging,
				(v) => {
					settings.debugLogging = v;
					this.save();
				},
				'Write debug-level detail to the plugin log. Leave off for normal use; the preview and scroll paths are verbose.'
			)
		);
		const resetBtn = resetStrip.createEl('button', {
			cls: 'kbc-set-btn-warn',
			text: 'Reset to defaults',
			attr: { type: 'button' }
		});
		resetBtn.addEventListener('click', () => {
			new ConfirmModal(this.app, {
				title: 'Reset settings to defaults?',
				body: `Reset all ${countStoredSettings()} stored settings, including the custom output path, the template folder and filenames, and the six callout colors. Your notes, the documents already exported and the log file are kept. This cannot be undone.`,
				ctaText: 'Reset',
				danger: true,
				onConfirm: async () => {
					this.plugin.settings = structuredClone(DEFAULT_SETTINGS);
					await this.plugin.saveSettings();
					this.plugin.refreshIcons();
					this.display();
					notify('Settings reset to defaults', 'success');
				}
			}).open();
		});

		// The log path is a fact, not a setting, so it sits under the strips beside
		// the switch that decides what goes into it.
		const logPath = this.plugin.logger.getLogPath();
		const logLine = containerEl.createDiv({ cls: 'kbc-set-log' });
		logLine.createSpan({ cls: 'kbc-set-log-label', text: 'LOG' });
		logLine.createSpan({ cls: 'kbc-set-log-path', text: logPath });
		const copyBtn = logLine.createEl('button', { cls: 'kbc-set-linkbtn', text: 'Copy path', attr: { type: 'button' } });
		copyBtn.addEventListener('click', async () => {
			try {
				await navigator.clipboard.writeText(logPath);
				copyBtn.setText('Copied');
			} catch {
				copyBtn.setText('Select the path above');
			}
			window.setTimeout(() => copyBtn.setText('Copy path'), 1400);
		});

		refreshExport();
		refreshImages();
		refreshCallout();
		refreshTemplates();
	}
}
