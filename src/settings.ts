import { App, PluginSettingTab, Setting } from 'obsidian';
import KBConverterPlugin from './main';
import { ConfirmModal } from './modals';
import { notify } from './notify';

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

	// Source callout settings
	insertSourceCallout: boolean;
	sourceCalloutType: string;  // note, info, etc.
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

	debugLogging: false
};

export class KBConverterSettingTab extends PluginSettingTab {
	plugin: KBConverterPlugin;

	// Section open/closed state, preserved across the re-renders that dependent
	// controls trigger so toggling one option does not collapse the page
	private openSections: Set<string> = new Set(['Export']);

	constructor(app: App, plugin: KBConverterPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Create a collapsible section. This tab is well past the flat-heading
	 * threshold (six groups, twenty-plus controls), so sections are native
	 * <details> elements rather than bare headings.
	 */
	private section(title: string): HTMLElement {
		const details = this.containerEl.createEl('details', { cls: 'kbc-settings-section' });
		if (this.openSections.has(title)) {
			details.setAttr('open', '');
		}
		details.createEl('summary', { text: title });
		details.addEventListener('toggle', () => {
			if (details.open) {
				this.openSections.add(title);
			} else {
				this.openSections.delete(title);
			}
		});
		return details.createDiv({ cls: 'kbc-settings-section-body' });
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('kbc-root');
		containerEl.addClass('kbc-settings');

		const importSettings = this.plugin.settings.importSettings;

		// ---------- Export ----------
		const exportEl = this.section('Export');

		new Setting(exportEl)
			.setName('Output directory')
			.setDesc('Where to save exported DOCX files')
			.addDropdown(dropdown => {
				dropdown
					.addOption('same', 'Same folder as source')
					.addOption('custom', 'Custom folder')
					.setValue(this.plugin.settings.outputDirectory)
					.onChange(async (value: 'same' | 'custom') => {
						this.plugin.settings.outputDirectory = value;
						await this.plugin.saveSettings();
						this.display(); // Refresh to show/hide custom path
					});
			});

		if (this.plugin.settings.outputDirectory === 'custom') {
			new Setting(exportEl)
				.setName('Custom output path')
				.setDesc('Path relative to vault root')
				.addText(text => {
					text
						.setPlaceholder('exports/')
						.setValue(this.plugin.settings.customOutputPath)
						.onChange(async (value) => {
							this.plugin.settings.customOutputPath = value;
							await this.plugin.saveSettings();
						});
				});
		}

		new Setting(exportEl)
			.setName('Wiki-link handling')
			.setDesc('How to handle [[wiki-links]] when exporting')
			.addDropdown(dropdown => {
				dropdown
					.addOption('remove', 'Remove entirely')
					.addOption('convert-to-text', 'Convert to plain text')
					.setValue(this.plugin.settings.wikiLinkBehavior)
					.onChange(async (value: 'remove' | 'convert-to-text') => {
						this.plugin.settings.wikiLinkBehavior = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(exportEl)
			.setName('Render frontmatter sections')
			.setDesc('Render kb_export frontmatter as structured document sections (Purpose, Scope, etc.) on export')
			.addToggle(toggle => {
				toggle
					.setValue(this.plugin.settings.frontmatterExport.enabled)
					.onChange(async (value) => {
						this.plugin.settings.frontmatterExport.enabled = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(exportEl)
			.setName('Strip duplicate title heading')
			.setDesc('Remove the first H1 from the body when the title comes from frontmatter')
			.addToggle(toggle => {
				toggle
					.setValue(this.plugin.settings.frontmatterExport.stripDuplicateHeader)
					.onChange(async (value) => {
						this.plugin.settings.frontmatterExport.stripDuplicateHeader = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(exportEl)
			.setName('Generate Table of Contents')
			.setDesc('Automatically insert a Table of Contents after the title when exporting')
			.addToggle(toggle => {
				toggle
					.setValue(this.plugin.settings.frontmatterExport.generateTableOfContents)
					.onChange(async (value) => {
						this.plugin.settings.frontmatterExport.generateTableOfContents = value;
						await this.plugin.saveSettings();
					});
			});

		// ---------- KB Preview ----------
		const previewEl = this.section('KB Preview');

		new Setting(previewEl)
			.setName('Enable KB Preview by default')
			.setDesc('Automatically enable KB Preview mode for files with kb_export frontmatter')
			.addToggle(toggle => {
				toggle
					.setValue(this.plugin.settings.kbPreview.defaultEnabled)
					.onChange(async (value) => {
						this.plugin.settings.kbPreview.defaultEnabled = value;
						await this.plugin.saveSettings();
					});
			});

		// ---------- Import ----------
		const importEl = this.section('Import (DOCX to Markdown)');

		new Setting(importEl)
			.setName('Image handling')
			.setDesc('How to handle images in DOCX files')
			.addDropdown(dropdown => {
				dropdown
					.addOption('extract', 'Extract to files')
					.addOption('embed', 'Embed as base64')
					.addOption('ignore', 'Ignore images')
					.setValue(importSettings.imageHandling)
					.onChange(async (value: 'extract' | 'embed' | 'ignore') => {
						importSettings.imageHandling = value;
						await this.plugin.saveSettings();
						this.display();
					});
			});

		// Only show asset location settings when extracting images
		if (importSettings.imageHandling === 'extract') {
			new Setting(importEl)
				.setName('Assets location')
				.setDesc('Where to save extracted images')
				.addDropdown(dropdown => {
					dropdown
						.addOption('subfolder', 'Subfolder next to markdown')
						.addOption('same', 'Same folder as markdown')
						.addOption('custom', 'Custom vault folder')
						.setValue(importSettings.assetsLocation)
						.onChange(async (value: 'subfolder' | 'same' | 'custom') => {
							importSettings.assetsLocation = value;
							await this.plugin.saveSettings();
							this.display();
						});
				});

			if (importSettings.assetsLocation === 'subfolder') {
				new Setting(importEl)
					.setName('Assets folder name')
					.setDesc('Name of the assets folder (e.g., _assets, images, attachments)')
					.addText(text => {
						text
							.setPlaceholder('_assets')
							.setValue(importSettings.assetsFolderName)
							.onChange(async (value) => {
								importSettings.assetsFolderName = value || '_assets';
								await this.plugin.saveSettings();
							});
					});
			}

			if (importSettings.assetsLocation === 'custom') {
				new Setting(importEl)
					.setName('Custom assets path')
					.setDesc('Path relative to vault root (e.g., attachments, media/images)')
					.addText(text => {
						text
							.setPlaceholder('attachments')
							.setValue(importSettings.customAssetsPath)
							.onChange(async (value) => {
								importSettings.customAssetsPath = value;
								await this.plugin.saveSettings();
							});
					});
			}

			if (importSettings.assetsLocation !== 'same') {
				new Setting(importEl)
					.setName('Create document subfolder')
					.setDesc('Create a subfolder for each document (e.g., _assets/MyDoc/image.png)')
					.addToggle(toggle => {
						toggle
							.setValue(importSettings.createDocumentSubfolder)
							.onChange(async (value) => {
								importSettings.createDocumentSubfolder = value;
								await this.plugin.saveSettings();
							});
					});
			}

			new Setting(importEl)
				.setName('Image link format')
				.setDesc('Format for image links in converted markdown')
				.addDropdown(dropdown => {
					dropdown
						.addOption('wikilink', 'Wiki-link: ![[image.png]]')
						.addOption('markdown-relative', 'Markdown relative: ![](./path/image.png)')
						.addOption('markdown-absolute', 'Markdown absolute: ![](/path/image.png)')
						.setValue(importSettings.imageLinkFormat)
						.onChange(async (value: 'wikilink' | 'markdown-relative' | 'markdown-absolute') => {
							importSettings.imageLinkFormat = value;
							await this.plugin.saveSettings();
						});
				});
		}

		// ---------- Source document callout ----------
		const calloutEl = this.section('Source document callout');

		new Setting(calloutEl)
			.setName('Insert source callout')
			.setDesc('Add a callout indicating the original DOCX source file')
			.addToggle(toggle => {
				toggle
					.setValue(importSettings.insertSourceCallout)
					.onChange(async (value) => {
						importSettings.insertSourceCallout = value;
						await this.plugin.saveSettings();
						this.display();
					});
			});

		if (importSettings.insertSourceCallout) {
			new Setting(calloutEl)
				.setName('Callout type')
				.setDesc('Type of callout to use (note, info, tip, etc.)')
				.addText(text => {
					text
						.setPlaceholder('note')
						.setValue(importSettings.sourceCalloutType)
						.onChange(async (value) => {
							importSettings.sourceCalloutType = value || 'note';
							await this.plugin.saveSettings();
						});
					text.inputEl.addClass('kbc-input-narrow');
				});

			new Setting(calloutEl)
				.setName('Callout title')
				.setDesc('Title for the source callout')
				.addText(text => {
					text
						.setPlaceholder('Source Document')
						.setValue(importSettings.sourceCalloutTitle)
						.onChange(async (value) => {
							importSettings.sourceCalloutTitle = value || 'Source Document';
							await this.plugin.saveSettings();
						});
				});
		}

		// ---------- Template auto-apply ----------
		const templateEl = this.section('Template auto-apply');

		new Setting(templateEl)
			.setName('Auto-apply template')
			.setDesc('Automatically prepend template based on filename keywords (How-To, Procedure, Runbook)')
			.addToggle(toggle => {
				toggle
					.setValue(importSettings.autoApplyTemplate)
					.onChange(async (value) => {
						importSettings.autoApplyTemplate = value;
						await this.plugin.saveSettings();
						this.display();
					});
			});

		if (importSettings.autoApplyTemplate) {
			new Setting(templateEl)
				.setName('Template folder')
				.setDesc('Folder containing templates (relative to vault root)')
				.addText(text => {
					text
						.setPlaceholder('path/to/templates')
						.setValue(importSettings.templateBasePath)
						.onChange(async (value) => {
							importSettings.templateBasePath = value;
							await this.plugin.saveSettings();
						});
				});

			const templateFields: Array<{ key: 'howto' | 'procedure' | 'runbook'; name: string; placeholder: string }> = [
				{ key: 'howto', name: 'How-To template', placeholder: 'TPL - How-To.md' },
				{ key: 'procedure', name: 'Procedure template', placeholder: 'TPL - Procedure.md' },
				{ key: 'runbook', name: 'Runbook template', placeholder: 'TPL - Runbook.md' },
			];

			for (const field of templateFields) {
				new Setting(templateEl)
					.setName(field.name)
					.setDesc(`Filename of the ${field.name.replace(' template', '')} template`)
					.addText(text => {
						text
							.setPlaceholder(field.placeholder)
							.setValue(importSettings.templateNames[field.key])
							.onChange(async (value) => {
								importSettings.templateNames[field.key] = value;
								await this.plugin.saveSettings();
							});
					});
			}
		}

		// ---------- Advanced ----------
		const advancedEl = this.section('Advanced');

		new Setting(advancedEl)
			.setName('Debug logging')
			.setDesc('Write debug-level detail to the plugin log. Leave off for normal use; the preview and scroll paths are verbose.')
			.addToggle(toggle => {
				toggle
					.setValue(this.plugin.settings.debugLogging)
					.onChange(async (value) => {
						this.plugin.settings.debugLogging = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(advancedEl)
			.setName('Log file')
			.setDesc(this.plugin.logger.getLogPath());

		new Setting(advancedEl)
			.setName('DOCX styling')
			.setDesc('Callout colors, code block styling, and table styling are edited directly in data.json; they have no controls here.');

		// ---------- Danger zone ----------
		const dangerZone = containerEl.createDiv({ cls: 'kbc-danger-zone' });
		dangerZone.createEl('h3', { text: 'Danger zone', cls: 'kbc-danger-zone-title' });

		new Setting(dangerZone)
			.setName('Delete source after conversion')
			.setDesc('Permanently delete the DOCX file after converting it to Markdown. Each deletion is confirmed before it happens.')
			.addToggle(toggle => {
				toggle
					.setValue(importSettings.deleteSourceAfterConversion)
					.onChange(async (value) => {
						importSettings.deleteSourceAfterConversion = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(dangerZone)
			.setName('Reset all settings')
			.setDesc('Restore every KB Converter setting to its default value.')
			.addButton(button => {
				button
					.setButtonText('Reset to defaults')
					.setWarning()
					.onClick(() => {
						new ConfirmModal(this.app, {
							title: 'Reset settings to defaults?',
							body: 'Every KB Converter setting returns to its default value. This cannot be undone.',
							ctaText: 'Reset',
							danger: true,
							onConfirm: async () => {
								this.plugin.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
								await this.plugin.saveSettings();
								this.display();
								notify('Settings reset to defaults', 'success');
							}
						}).open();
					});
			});
	}
}
