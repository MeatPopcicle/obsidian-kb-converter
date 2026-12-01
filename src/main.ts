import { Plugin, TFile, normalizePath, MarkdownView, MenuItem } from 'obsidian';
import { KBConverterSettings, DEFAULT_SETTINGS, KBConverterSettingTab, ImportSettings, SOURCE_CALLOUT_TYPES, SourceCalloutType } from './settings';
import { drawIcon, IconDef } from './icon';
import { GLYPHS } from './glyphs';
import { ConfirmModal } from './modals';
import { notify, notifyProgress, ProgressNotice } from './notify';
import { COMPANY_STYLES } from './generators/company-styles';
import { parseMarkdown } from './parsers/markdown-parser';
import { DocxGenerator } from './generators/docx-generator';
import { VaultImageResolver } from './utils/image-resolver';
import { TranscludeResolver } from './utils/transclude-resolver';
import { convertImageEmbedsToMarkdown } from './utils/wiki-link-remover';
import { DocxToMdConverter } from './converters/docx-to-md';
import { Logger } from './utils/logger';
import { DocxView, DOCX_VIEW_TYPE } from './views/docx-view';
import { generatePreviewHtml } from './generators/html-section-generator';
import { extractKBSections, ExtractedSections, findKBSectionHeadings } from './utils/section-extractor';
import { DOCUMENT_FIELD_CONFIGS, KBExportFrontmatter } from './types/document-schemas';
import { stringify as stringifyYaml } from 'yaml';

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Fill `defaults` from `stored`, one key at a time and all the way down. A stored
 * object contributes its own keys and leaves the rest of the default in place, so a
 * setting added inside a nested object since the vault last saved still arrives with
 * its default. Arrays and primitives replace wholesale.
 */
function mergeDefaults(defaults: unknown, stored: unknown): unknown {
	if (!isPlainObject(defaults) || !isPlainObject(stored)) {
		return stored === undefined ? defaults : stored;
	}
	const out: Record<string, unknown> = defaults;
	for (const [key, value] of Object.entries(stored)) {
		out[key] = key in out ? mergeDefaults(out[key], value) : value;
	}
	return out;
}

// Type for accessing extracted section fields by key
type ExtractedSectionsFields = Pick<ExtractedSections, 'purpose' | 'scope' | 'prerequisites' | 'dependencies' | 'related_documents'>;

export default class KBConverterPlugin extends Plugin {
	settings: KBConverterSettings;
	logger: Logger;

	// KB Preview state - tracks which files have KB Preview enabled
	private kbPreviewEnabled: Map<string, boolean> = new Map();

	async onload() {
		await this.loadSettings();

		// Initialize logger (manifest.dir = actual plugin folder, symlink-name safe)
		this.logger = new Logger(this.app, this.manifest.dir);
		this.logger.setDebugEnabled(this.settings.debugLogging);
		this.logger.info('KB Converter plugin loading...');

		// Register the DOCX view for inline preview
		this.registerView(DOCX_VIEW_TYPE, (leaf) => new DocxView(leaf, this));

		// Register .docx extension to use our view
		this.registerExtensions(['docx'], DOCX_VIEW_TYPE);

		// Add command: Export current note to DOCX
		this.addCommand({
			id: 'export-to-docx',
			name: 'Export current note to DOCX',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension === 'md') {
					if (!checking) {
						this.exportToDocx(file);
					}
					return true;
				}
				return false;
			}
		});

		// Add command: Convert DOCX to Markdown (file picker)
		this.addCommand({
			id: 'import-docx',
			name: 'Import DOCX file to Markdown',
			callback: () => {
				this.importDocx();
			}
		});

		// Add command: Clear log file
		this.addCommand({
			id: 'clear-log',
			name: 'Clear KB Converter log file',
			callback: () => {
				new ConfirmModal(this.app, {
					title: 'Clear the log file?',
					body: 'All recorded diagnostic output is discarded. This cannot be undone.',
					ctaText: 'Clear log',
					danger: true,
					onConfirm: async () => {
						await this.logger.clear();
						notify('Log file cleared', 'success');
					}
				}).open();
			}
		});

		// Add command: Process KB Notes (extract sections to frontmatter)
		this.addCommand({
			id: 'process-kb-notes',
			name: 'Process KB Notes (extract sections to frontmatter)',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension === 'md') {
					if (!checking) {
						this.processKBNotes(file);
					}
					return true;
				}
				return false;
			}
		});

		// Register file menu for .md files (export)
		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (file instanceof TFile && file.extension === 'md') {
					menu.addItem((item) => {
						item
							.setTitle('Export to DOCX')
							.onClick(() => this.exportToDocx(file));
						this.setMenuIcon(item, GLYPHS.export);
					});
				}
			})
		);

		// Register file menu for .docx files (import/convert)
		this.registerEvent(
			this.app.workspace.on('file-menu', (menu, file) => {
				if (file instanceof TFile && file.extension === 'docx') {
					menu.addItem((item) => {
						item
							.setTitle('Convert to Markdown')
							.onClick(() => this.convertDocxFromVault(file));
						this.setMenuIcon(item, GLYPHS.import);
					});
				}
			})
		);

		// Add settings tab
		this.addSettingTab(new KBConverterSettingTab(this.app, this));

		// Note: We no longer use post-processor for injection as it fights with Obsidian's
		// rendering pipeline. Instead, we inject directly from the button click handler.

		// Add toggle button when leaf changes
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', (leaf) => {
				if (leaf?.view instanceof MarkdownView) {
					this.addKBPreviewToggle(leaf.view);
				}
			})
		);

		// Also handle layout-ready for initial load
		this.app.workspace.onLayoutReady(() => {
			const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (activeView) {
				this.addKBPreviewToggle(activeView);
			}
		});

		// Add command to toggle KB Preview
		this.addCommand({
			id: 'toggle-kb-preview',
			name: 'Toggle KB Preview mode',
			checkCallback: (checking: boolean) => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (view?.file) {
					if (!checking) {
						const filePath = view.file.path;
						const willEnable = !this.isKBPreviewEnabled(filePath);
						this.toggleKBPreview(filePath);
						// Update toggle button state
						const toggleBtn = view.containerEl.querySelector('.kbc-preview-toggle') as HTMLElement;
						if (toggleBtn) {
							this.updateToggleState(toggleBtn, filePath);
						}
						// Same injection/cleanup flow as the header button
						void this.applyKBPreviewState(view, filePath, willEnable);
					}
					return true;
				}
				return false;
			}
		});

		this.logger.info('KB Converter plugin loaded successfully');
	}

	onunload() {
		// Disconnect all scroll-persistence observers
		for (const observer of this.kbPreviewObservers.values()) {
			observer.disconnect();
		}
		this.kbPreviewObservers.clear();

		// Remove injected preview containers and unhide preamble elements
		document.querySelectorAll('.kbc-preview-before, .kbc-preview-after').forEach(el => el.remove());
		document.querySelectorAll('.kbc-preview-hidden').forEach(el => el.classList.remove('kbc-preview-hidden'));
		document.querySelectorAll('.kbc-preview-toggle').forEach(el => el.remove());

		console.log('KB Converter plugin unloaded');
	}

	/**
	 * Check if KB Preview is enabled for a file
	 * Returns the file-specific setting, or the default from settings if not set
	 */
	isKBPreviewEnabled(filePath: string): boolean {
		const fileState = this.kbPreviewEnabled.get(filePath);
		if (fileState !== undefined) {
			return fileState;
		}
		// Use default setting if file hasn't been explicitly toggled
		return this.settings.kbPreview?.defaultEnabled ?? false;
	}

	/**
	 * Toggle KB Preview for a file
	 */
	toggleKBPreview(filePath: string): void {
		const current = this.isKBPreviewEnabled(filePath);
		const newState = !current;
		this.logger.debug('[KB Preview] Toggle', { filePath, newState });
		this.kbPreviewEnabled.set(filePath, newState);
	}

	/**
	 * Add KB Preview toggle button to a markdown view
	 */
	private addKBPreviewToggle(view: MarkdownView): void {
		// Check if this file has kb_export in frontmatter
		const file = view.file;
		if (!file) {
			this.logger.debug('[KB Preview] No file in view');
			return;
		}

		const cache = this.app.metadataCache.getFileCache(file);
		const hasKbExport = cache?.frontmatter?.kb_export !== undefined;

		// Remove existing toggle if file doesn't have kb_export
		const existingToggle = view.containerEl.querySelector('.kbc-preview-toggle');
		if (!hasKbExport) {
			if (existingToggle) {
				existingToggle.remove();
				this.logger.debug('[KB Preview] Removed toggle (no kb_export)');
			}
			return;
		}

		// Toggle already exists, just update its state
		if (existingToggle) {
			this.updateToggleState(existingToggle as HTMLElement, file.path);
			return;
		}

		this.logger.debug('[KB Preview] Adding toggle button (kb_export found)');

		// addAction is the sanctioned API for view header buttons; the plugin
		// does not insert its own elements into core's .view-actions
		// The icon named here is drawn over at once by updateToggleState, which picks
		// the glyph or the Obsidian icon according to the Nerd Font setting.
		const toggleBtn = view.addAction('file-text', 'Toggle KB Preview', async () => {
			if (!view.file) {
				this.logger.debug('[KB Preview] No file in view');
				return;
			}

			const filePath = view.file.path;
			const willEnable = !this.isKBPreviewEnabled(filePath);

			this.logger.debug('[KB Preview] Button clicked', { willEnable, filePath });

			this.toggleKBPreview(filePath);
			this.updateToggleState(toggleBtn, filePath);

			await this.applyKBPreviewState(view, filePath, willEnable);
		});
		toggleBtn.addClass('kbc-preview-toggle');

		this.updateToggleState(toggleBtn, file.path);
		this.logger.debug('[KB Preview] Toggle button added');
	}

	/**
	 * Update toggle button visual state.
	 * State is signalled by icon and label as well as color, so the active
	 * state is not conveyed by color alone.
	 */
	private updateToggleState(toggleBtn: HTMLElement, filePath: string): void {
		const isEnabled = this.isKBPreviewEnabled(filePath);
		toggleBtn.toggleClass('is-active', isEnabled);
		drawIcon(toggleBtn, isEnabled ? GLYPHS.previewOn : GLYPHS.previewOff, this.settings.nerdFontIcons);
		toggleBtn.setAttribute('aria-pressed', String(isEnabled));
		toggleBtn.setAttribute('aria-label', isEnabled ? 'KB Preview: On' : 'KB Preview: Off');
	}

	/**
	 * Apply the current KB Preview state to a view: inject when enabling
	 * (switching to reading mode first if needed), clean up when disabling.
	 * Shared by the header toggle button and the toggle command.
	 */
	private async applyKBPreviewState(view: MarkdownView, filePath: string, enable: boolean): Promise<void> {
		if (!enable) {
			this.cleanupKBPreview(filePath, view);
			return;
		}

		if (view.getMode() === 'source') {
			this.logger.debug('[KB Preview] Switching to reading mode');
			const state = view.leaf.getViewState();
			if (state.state) {
				state.state.mode = 'preview';
				await view.leaf.setViewState(state);
			}
			// Longer delay when switching modes
			setTimeout(() => {
				this.injectKBPreviewDirectly(view, filePath);
			}, 200);
		} else {
			// Already in reading mode, inject after short delay
			this.logger.debug('[KB Preview] Will inject after delay', { filePath });
			setTimeout(() => {
				this.injectKBPreviewDirectly(view, filePath);
			}, 100);
		}
	}


	// Store observer references for cleanup
	private kbPreviewObservers: Map<string, MutationObserver> = new Map();

	/**
	 * Inject KB Preview directly without relying on post-processor
	 * Called from button click handler after DOM has settled
	 *
	 * Smart Preview: Only injects frontmatter sections that don't already exist in the body
	 */
	private injectKBPreviewDirectly(view: MarkdownView, filePath: string): void {
		this.logger.debug('[KB Preview] Direct injection starting', { file: filePath });

		// Get frontmatter from cache
		const cache = this.app.metadataCache.getFileCache(view.file!);
		const frontmatter = cache?.frontmatter;

		if (!frontmatter?.kb_export) {
			this.logger.debug('[KB Preview] No kb_export in frontmatter', { file: filePath });
			return;
		}

		// Find the preview container
		const previewView = view.containerEl.querySelector('.markdown-reading-view');
		if (!previewView) {
			this.logger.debug('[KB Preview] No reading view container', { file: filePath });
			return;
		}

		const previewSizer = previewView.querySelector('.markdown-preview-sizer') as HTMLElement;
		if (!previewSizer) {
			this.logger.debug('[KB Preview] No preview sizer', { file: filePath });
			return;
		}

		// Smart Preview: Detect which KB sections already exist in the body
		const sectionsInBody = this.detectBodySections(previewSizer);
		this.logger.debug('[KB Preview] Sections found in body', {
			file: filePath,
			sections: Array.from(sectionsInBody)
		});

		// Generate the HTML, skipping sections that exist in body
		const { before, after } = generatePreviewHtml(frontmatter, {
			skipSections: sectionsInBody
		});
		this.logger.debug('[KB Preview] Generated HTML for direct injection', {
			file: filePath,
			beforeLength: before.length,
			afterLength: after.length,
			skippedSections: Array.from(sectionsInBody)
		});

		// Perform initial injection
		this.performInjection(previewSizer, before, after, filePath);

		// Hide the first H1 in the document body (since title is in frontmatter)
		this.hidePreamble(previewSizer, filePath);

		// Set up MutationObserver to re-inject when scrolling removes our content
		this.setupScrollPersistence(previewSizer, before, after, filePath);
	}

	/**
	 * Detect which KB sections already exist in the document body
	 * Scans for H2 headings matching KB field names
	 */
	private detectBodySections(previewSizer: HTMLElement): Set<string> {
		const h2Elements = previewSizer.querySelectorAll('h2');
		const headingTexts: string[] = [];

		h2Elements.forEach(h2 => {
			// Skip headings in our injected preview containers
			if (h2.closest('.kbc-preview-before') || h2.closest('.kbc-preview-after')) {
				return;
			}
			const text = h2.textContent?.trim();
			if (text) {
				headingTexts.push(text);
			}
		});

		return findKBSectionHeadings(headingTexts);
	}

	/**
	 * Actually insert the KB Preview containers into the DOM
	 */
	private performInjection(
		previewSizer: HTMLElement,
		before: string,
		after: string,
		filePath: string
	): void {
		// Remove existing containers first
		previewSizer.querySelector('.kbc-preview-before')?.remove();
		previewSizer.querySelector('.kbc-preview-after')?.remove();

		if (before) {
			const beforeContainer = document.createElement('div');
			beforeContainer.className = 'kbc-root kbc-preview-before';
			this.applyExportPalette(beforeContainer);
			beforeContainer.innerHTML = before;
			previewSizer.insertBefore(beforeContainer, previewSizer.firstChild);
			this.logger.debug('[KB Preview] Inserted before container', { file: filePath });
		}

		if (after) {
			const afterContainer = document.createElement('div');
			afterContainer.className = 'kbc-root kbc-preview-after';
			this.applyExportPalette(afterContainer);
			afterContainer.innerHTML = after;
			previewSizer.appendChild(afterContainer);
			this.logger.debug('[KB Preview] Inserted after container', { file: filePath });
		}
	}

	/**
	 * Publish the DOCX export palette to a preview container as custom properties.
	 *
	 * The preview exists to show what the exported document will look like, so its
	 * brand colors have to come from the same constants the DOCX generator uses
	 * rather than being duplicated in the stylesheet. These values live in
	 * TypeScript (COMPANY_STYLES and the table style setting), which makes them
	 * genuinely dynamic, so setting them inline is the sanctioned escape hatch;
	 * styles.css then refers only to the custom properties.
	 */
	private applyExportPalette(container: HTMLElement): void {
		const table = this.settings.tableStyle;
		container.style.setProperty('--kbc-brand-heading', `#${COMPANY_STYLES.headingColor}`);
		container.style.setProperty('--kbc-table-header-bg', `#${table.headerBackground}`);
		container.style.setProperty('--kbc-table-header-text', `#${table.headerTextColor}`);
		container.style.setProperty('--kbc-table-border', `#${table.borderColor}`);
	}

	/**
	 * Hide preamble: the H1 title and any content before the first heading
	 * In KB docs, content between H1 and first section heading is typically
	 * navigation links and intro prose already covered by frontmatter sections
	 */
	private hidePreamble(previewSizer: HTMLElement, filePath: string): void {
		// Find the first H1 in body content (not in our injected containers)
		const h1 = previewSizer.querySelector('h1:not(.kbc-preview-before h1)');
		if (!h1) {
			this.logger.debug('[KB Preview] No H1 found to hide', { file: filePath });
			return;
		}

		// Hide the H1 itself
		(h1 as HTMLElement).classList.add('kbc-preview-hidden');
		this.logger.debug('[KB Preview] Hidden H1', { file: filePath, text: h1.textContent?.substring(0, 50) });

		// Walk siblings after the H1's block wrapper, hiding until we hit an element with a heading.
		// Start from the H1's own ancestor that is a direct child of the sizer (Obsidian wraps each
		// block in an .el-* div). Do NOT use closest('.markdown-preview-section'): the sizer itself
		// carries that class, so closest returns the sizer, whose nextElementSibling is nothing, and
		// the whole walk silently does nothing. Verified live 2026-10-15; see docs/ui-inventory.md 8.11.
		let current: Element | null = h1;
		while (current.parentElement && current.parentElement !== previewSizer) {
			current = current.parentElement;
		}
		current = current.nextElementSibling;

		while (current) {
			// Stop if we hit our injected containers
			if (current.classList.contains('kbc-preview-before') || current.classList.contains('kbc-preview-after')) {
				current = current.nextElementSibling;
				continue;
			}

			// Stop if this element contains a heading
			if (current.querySelector('h1, h2, h3, h4, h5, h6') || /^H[1-6]$/.test(current.tagName)) {
				break;
			}

			(current as HTMLElement).classList.add('kbc-preview-hidden');
			this.logger.debug('[KB Preview] Hidden preamble element', { file: filePath, tag: current.tagName });
			current = current.nextElementSibling;
		}
	}

	/**
	 * Set up MutationObserver to re-inject content when Obsidian's virtual scroll removes it
	 */
	private setupScrollPersistence(
		previewSizer: HTMLElement,
		before: string,
		after: string,
		filePath: string
	): void {
		// Clean up any existing observer for this file
		const existingObserver = this.kbPreviewObservers.get(filePath);
		if (existingObserver) {
			existingObserver.disconnect();
		}

		const observer = new MutationObserver(() => {
			// Only re-inject a container if it SHOULD exist (non-empty HTML) and
			// is missing. Checking presence alone loops forever when one side is
			// empty: performInjection never creates it, every mutation re-fires.
			const missingBefore = !!before && !previewSizer.querySelector('.kbc-preview-before');
			const missingAfter = !!after && !previewSizer.querySelector('.kbc-preview-after');

			if (!missingBefore && !missingAfter) {
				return;
			}

			// Only re-inject if KB Preview is still enabled for this file
			if (!this.isKBPreviewEnabled(filePath)) {
				return;
			}

			// Pause the observer so our own DOM writes don't re-trigger it
			observer.disconnect();
			this.logger.debug('[KB Preview] Re-injecting after scroll', { file: filePath });
			this.performInjection(previewSizer, before, after, filePath);
			this.hidePreamble(previewSizer, filePath);
			observer.observe(previewSizer, { childList: true, subtree: false });
		});

		observer.observe(previewSizer, {
			childList: true,
			subtree: false
		});

		this.kbPreviewObservers.set(filePath, observer);
		this.logger.debug('[KB Preview] Scroll persistence observer set up', { file: filePath });
	}

	/**
	 * Clean up observers when disabling KB Preview
	 */
	private cleanupKBPreview(filePath: string, view: MarkdownView): void {
		// Disconnect observer
		const observer = this.kbPreviewObservers.get(filePath);
		if (observer) {
			observer.disconnect();
			this.kbPreviewObservers.delete(filePath);
		}

		// Remove containers
		view.containerEl.querySelector('.kbc-preview-before')?.remove();
		view.containerEl.querySelector('.kbc-preview-after')?.remove();

		// Unhide preamble elements
		view.containerEl.querySelectorAll('.kbc-preview-hidden').forEach(el => {
			el.classList.remove('kbc-preview-hidden');
		});
	}

	/**
	 * Process KB Notes - extracts KB sections from body to frontmatter
	 * Creates a complete template with all expected fields for the doc_type
	 */
	async processKBNotes(file: TFile): Promise<void> {
		this.logger.info(`Processing KB Notes: ${file.path}`);

		try {
			// Read file content
			const content = await this.app.vault.read(file);

			// Check if file has frontmatter delimiters but parsing might have failed
			const hasFrontmatterDelimiters = content.startsWith('---\n');

			// Parse to get frontmatter and AST
			const { ast, frontmatter } = parseMarkdown(content, {
				removeWikiLinks: false,
				convertWikiLinksToText: false
			});

			// Warn if frontmatter delimiters exist but parsing returned null
			// This indicates corrupted YAML that would be lost
			if (hasFrontmatterDelimiters && !frontmatter) {
				this.logger.error('Frontmatter parsing failed - file has YAML delimiters but content could not be parsed');
				notify('Frontmatter YAML appears to be malformed. Fix the YAML syntax first.', 'error');
				return;
			}

			// Get existing kb_export or create new one
			const existingKbExport = (frontmatter?.kb_export as KBExportFrontmatter) || {};

			// Determine doc_type - detect from filename, fallback to existing
			// Filename detection takes precedence since it's more reliable
			const detectedDocType = this.detectDocTypeFromName(file.basename);
			const docType = detectedDocType || existingKbExport.doc_type || 'howto';

			this.logger.debug('Existing kb_export from frontmatter:', {
				hasFrontmatter: !!frontmatter,
				hasKbExport: !!frontmatter?.kb_export,
				existingKeys: Object.keys(existingKbExport),
				purpose: existingKbExport.purpose,
				scope: existingKbExport.scope,
				prerequisites: existingKbExport.prerequisites,
			});

			// Extract KB sections from body
			const extracted = extractKBSections(ast);

			this.logger.debug('Extracted sections from body:', {
				foundInBody: Array.from(extracted.foundInBody),
				hasScope: !!extracted.scope,
				hasPrerequisites: !!extracted.prerequisites,
			});

			// Get expected fields for this document type
			const fieldConfig = DOCUMENT_FIELD_CONFIGS[docType] || DOCUMENT_FIELD_CONFIGS.howto;
			const allFields = [...fieldConfig.before, ...fieldConfig.after];

			// Build merged kb_export:
			// - Body sections take precedence
			// - Then existing frontmatter values
			// - Finally, empty placeholders for missing fields
			const mergedKbExport: Record<string, unknown> = {
				doc_type: docType,
				title: existingKbExport.title || file.basename,
			};

			// Add fields in order, with appropriate defaults
			for (const config of allFields) {
				const key = config.key as keyof ExtractedSectionsFields;

				// Priority: body extraction > existing frontmatter > empty placeholder
				if (extracted[key] !== undefined) {
					mergedKbExport[key] = extracted[key];
				} else if (existingKbExport[key as keyof KBExportFrontmatter] !== undefined) {
					mergedKbExport[key] = existingKbExport[key as keyof KBExportFrontmatter];
				} else {
					// Empty placeholder
					mergedKbExport[key] = '';
				}
			}

			// Add revision_history if it exists or create empty array
			mergedKbExport.revision_history = existingKbExport.revision_history || [];

			// Build new frontmatter object
			const newFrontmatter = {
				...(frontmatter || {}),
				kb_export: mergedKbExport
			};

			// Convert frontmatter to YAML
			// Let the library choose appropriate string types (quoted, block scalar, etc.)
			const yamlContent = stringifyYaml(newFrontmatter, {
				lineWidth: 0, // Don't wrap lines
				defaultKeyType: 'PLAIN',
			});

			// Rebuild file content
			// Find where frontmatter ends in original content
			const frontmatterMatch = content.match(/^---\n[\s\S]*?\n---\n?/);
			let bodyContent: string;

			if (frontmatterMatch) {
				bodyContent = content.slice(frontmatterMatch[0].length);
			} else {
				bodyContent = content;
			}

			const newContent = `---\n${yamlContent}---\n${bodyContent}`;

			// Save the file
			await this.app.vault.modify(file, newContent);

			const extractedCount = extracted.foundInBody.size;
			notify(`KB Notes processed: ${extractedCount} section(s) extracted to frontmatter`, 'success');
			this.logger.info(`KB Notes processed: ${extractedCount} sections extracted`, {
				extracted: Array.from(extracted.foundInBody)
			});

		} catch (error) {
			this.logger.error('Failed to process KB Notes', error);
			notify(`Failed to process KB Notes: ${error.message}`, 'error');
		}
	}

	/**
	 * Detect document type from filename keywords, or null if none match.
	 * Shared by Process KB Notes and template auto-apply.
	 */
	private detectDocTypeFromName(basename: string): 'howto' | 'procedure' | 'faq' | 'runbook' | null {
		const lowerName = basename.toLowerCase();

		if (lowerName.includes('procedure')) {
			return 'procedure';
		}
		if (lowerName.includes('runbook')) {
			return 'runbook';
		}
		if (lowerName.includes('faq')) {
			return 'faq';
		}
		if (lowerName.includes('how-to') || lowerName.includes('howto') || lowerName.includes('how to')) {
			return 'howto';
		}

		return null;
	}

	/**
	 * Draw a context-menu item's icon. The menu item is given its Obsidian icon
	 * through the public API either way; with the Nerd Font setting on, the glyph is
	 * drawn into the element that icon landed in. That element is not part of the
	 * public API, so a version of Obsidian that does not expose it simply keeps the
	 * Obsidian icon.
	 */
	private setMenuIcon(item: MenuItem, def: IconDef): void {
		item.setIcon(def.lucide[0]);
		if (!this.settings.nerdFontIcons) {
			return;
		}
		const iconEl = (item as unknown as { iconEl?: HTMLElement }).iconEl;
		if (iconEl) {
			drawIcon(iconEl, def, true);
		}
	}

	/**
	 * Redraw every icon the plugin has already drawn, after the Nerd Font setting
	 * changes. Context-menu items are built fresh each time a menu opens, so they
	 * need nothing here.
	 */
	refreshIcons(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(DOCX_VIEW_TYPE)) {
			const view = leaf.view;
			if (view instanceof DocxView) {
				view.refreshIcons();
			}
		}
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (!(view instanceof MarkdownView) || !view.file) {
				continue;
			}
			const toggle = view.containerEl.querySelector('.kbc-preview-toggle');
			if (toggle) {
				this.updateToggleState(toggle as HTMLElement, view.file.path);
			}
		}
	}

	async loadSettings() {
		// structuredClone is load-bearing: Object.assign copies one level only, so
		// sharing DEFAULT_SETTINGS would hand out its nested objects by reference and
		// every settings edit would mutate the exported constant, which also made
		// reset-to-defaults restore the mutated values. Do not simplify this away.
		//
		// The merge is recursive for the same reason it is a clone. A one-level
		// Object.assign replaces a whole nested object with the stored one, so a
		// setting added inside importSettings after that vault last saved comes back
		// undefined rather than defaulted. Vault-Test was in exactly that state on
		// 2026-11-25: its stored importSettings predated templateBasePath and
		// templateNames, which left template auto-apply reading undefined paths.
		this.settings = mergeDefaults(structuredClone(DEFAULT_SETTINGS), await this.loadData()) as KBConverterSettings;

		// Legacy key: templatePaths held three full vault paths before the folder and
		// the filenames were separated. Carry it over rather than silently dropping
		// the user's templates, then forget it.
		const stored = this.settings.importSettings as ImportSettings & { templatePaths?: Record<string, string> };
		if (stored.templatePaths) {
			const paths = stored.templatePaths;
			const folders = new Set<string>();
			for (const key of ['howto', 'procedure', 'runbook'] as const) {
				const full = paths[key];
				if (!full) {
					continue;
				}
				const cut = full.lastIndexOf('/');
				folders.add(cut === -1 ? '' : full.slice(0, cut));
				stored.templateNames[key] = cut === -1 ? full : full.slice(cut + 1);
			}
			if (folders.size === 1) {
				stored.templateBasePath = [...folders][0];
			}
			delete stored.templatePaths;
			this.logger?.info('Migrated importSettings.templatePaths to templateBasePath plus templateNames');
			await this.saveData(this.settings);
		}

		// The source callout type was a free text box until 2026-11-25, so a vault can
		// hold a type the exporter has no style for. Anything outside the closed set
		// becomes the default rather than being written into a note.
		const calloutType = this.settings.importSettings.sourceCalloutType;
		if (!SOURCE_CALLOUT_TYPES.includes(calloutType as SourceCalloutType)) {
			this.logger?.info(`Unknown source callout type "${calloutType}" replaced with "note"`);
			this.settings.importSettings.sourceCalloutType = 'note';
		}
	}

	/**
	 * Ask the user to approve a destructive action. Resolves false when the
	 * modal is dismissed any other way.
	 */
	private confirmDanger(title: string, body: string, ctaText: string): Promise<boolean> {
		return new Promise<boolean>(resolve => {
			new ConfirmModal(this.app, {
				title,
				body,
				ctaText,
				danger: true,
				onConfirm: () => resolve(true),
				onCancel: () => resolve(false)
			}).open();
		});
	}

	/**
	 * Resolve true if the path is free, or the user approves overwriting it
	 */
	private async confirmOverwrite(path: string): Promise<boolean> {
		if (!await this.app.vault.adapter.exists(path)) {
			return true;
		}
		return this.confirmDanger(
			'Replace existing file?',
			`"${path}" already exists. Its current contents are lost and replaced by this export. This cannot be undone.`,
			'Replace'
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.logger.setDebugEnabled(this.settings.debugLogging);
	}

	async exportToDocx(file: TFile) {
		this.logger.info(`Export to DOCX initiated: ${file.path}`);
		const progress = notifyProgress(`Exporting ${file.name}`);

		try {
			// Read markdown content
			this.logger.debug('Reading markdown content...');
			let content = await this.app.vault.read(file);
			this.logger.debug(`Content length: ${content.length} chars`);

			// 1. Resolve transcludes (![[note]] and ![[note#section]])
			const transcludeResolver = new TranscludeResolver(this.app);
			content = await transcludeResolver.resolve(content, file);
			this.logger.debug(`Content after transclude resolution: ${content.length} chars`);

			// 1b. Convert Obsidian image embeds to standard markdown images
			// (must happen before parsing, or the wiki-link plugin strips them)
			content = convertImageEmbedsToMarkdown(content);

			// 2. Parse markdown with remark (includes callout transformation and frontmatter extraction)
			const { ast, frontmatter } = parseMarkdown(content, {
				removeWikiLinks: this.settings.wikiLinkBehavior === 'remove',
				convertWikiLinksToText: this.settings.wikiLinkBehavior === 'convert-to-text'
			});

			// 3. Generate DOCX with frontmatter sections
			const imageResolver = new VaultImageResolver(this.app);
			const generator = new DocxGenerator(this.settings, imageResolver);

			// Build generate options
			const generateOptions: {
				frontmatter?: Record<string, unknown>;
				stripBodyHeader?: boolean;
				generateTableOfContents?: boolean;
			} = {};

			if (this.settings.frontmatterExport?.enabled && frontmatter) {
				generateOptions.frontmatter = frontmatter;
				generateOptions.stripBodyHeader = this.settings.frontmatterExport.stripDuplicateHeader;
				this.logger.debug('Frontmatter detected:', frontmatter);
			}

			// Add TOC if enabled
			if (this.settings.frontmatterExport?.generateTableOfContents) {
				generateOptions.generateTableOfContents = true;
			}

			const docxBuffer = await generator.generate(ast, generateOptions);

			// 4. Determine output path
			let outputPath: string;
			if (this.settings.outputDirectory === 'custom' && this.settings.customOutputPath) {
				const outputDir = this.settings.customOutputPath;
				// Ensure directory exists
				if (!await this.app.vault.adapter.exists(outputDir)) {
					await this.app.vault.createFolder(outputDir);
				}
				outputPath = `${outputDir}/${file.basename}.docx`;
			} else {
				// Same folder as source
				const folder = file.parent?.path || '';
				outputPath = folder ? `${folder}/${file.basename}.docx` : `${file.basename}.docx`;
			}

			// 5. Check if file exists and prompt for overwrite
			if (!await this.confirmOverwrite(outputPath)) {
				progress.finish('Export cancelled');
				return;
			}

			await this.app.vault.adapter.writeBinary(outputPath, docxBuffer);
			progress.finish(`Exported to ${outputPath}`);

		} catch (error) {
			this.logger.error('Export failed', error);
			progress.fail(`Export failed: ${error.message}`);
		}
	}

	async importDocx() {
		this.logger.info('Import DOCX initiated (file picker)');

		// Create file input element
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.docx';

		input.onchange = async (e) => {
			const file = (e.target as HTMLInputElement).files?.[0];
			if (!file) {
				this.logger.warn('No file selected');
				return;
			}

			this.logger.info(`File selected: ${file.name}, size: ${file.size} bytes`);
			const progress = notifyProgress(`Importing ${file.name}`);

			try {
				// Read the file as ArrayBuffer
				this.logger.debug('Reading file as ArrayBuffer...');
				const buffer = await file.arrayBuffer();
				this.logger.debug(`File read complete, buffer size: ${buffer.byteLength}`);

				const basename = file.name.replace(/\.docx$/i, '');

				// Convert DOCX to Markdown (honoring the image handling setting)
				const converter = new DocxToMdConverter(this.logger);
				const result = await converter.convert(
					buffer,
					basename,
					this.settings.importSettings.imageHandling
				);

				// Determine output location
				const activeFile = this.app.workspace.getActiveFile();
				const outputFolder = activeFile?.parent?.path || '';
				this.logger.info(`Output folder: ${outputFolder || '(vault root)'}`);

				// Save result
				await this.saveConversionResult(result, basename, outputFolder, progress);

			} catch (error) {
				this.logger.error('Import failed', error);
				progress.fail(`Import failed: ${error.message}`);
			}
		};

		// Trigger file picker
		input.click();
	}

	/**
	 * Convert a .docx file that exists in the vault
	 */
	async convertDocxFromVault(file: TFile) {
		this.logger.info(`Converting DOCX from vault: ${file.path}`);
		const progress = notifyProgress(`Converting ${file.name}`);

		try {
			// Read the file from vault
			this.logger.debug('Reading DOCX from vault...');
			const buffer = await this.app.vault.readBinary(file);
			this.logger.debug(`File read complete, size: ${buffer.byteLength} bytes`);

			const basename = file.basename;
			const outputFolder = file.parent?.path || '';

			// Convert DOCX to Markdown
			const converter = new DocxToMdConverter(this.logger);
			const imageHandling = this.settings.importSettings.imageHandling;
			const result = await converter.convert(buffer, basename, imageHandling);

			// Save result
			const mdPath = await this.saveConversionResult(result, basename, outputFolder, progress);

			// Delete source if enabled, always behind a confirmation. Nothing is
			// offered when the import was cancelled: there would be no converted note
			// for the source to have been replaced by.
			if (mdPath && this.settings.importSettings.deleteSourceAfterConversion) {
				const kept = result.images.length === 1
					? `The converted note "${mdPath}" and its one extracted image are kept.`
					: result.images.length > 0
						? `The converted note "${mdPath}" and its ${result.images.length} extracted images are kept.`
						: `The converted note "${mdPath}" is kept.`;
				const approved = await this.confirmDanger(
					'Delete the original DOCX?',
					`Permanently delete "${file.path}" from the vault. ${kept} This cannot be undone.`,
					'Delete'
				);
				if (approved) {
					await this.app.vault.delete(file);
					this.logger.info(`Deleted source file: ${file.path}`);
					notify(`Deleted ${file.name}`, 'success');
				} else {
					this.logger.info(`Source deletion declined: ${file.path}`);
				}
			}

		} catch (error) {
			this.logger.error('Conversion failed', error);
			progress.fail(`Conversion failed: ${error.message}`);
		}
	}

	/**
	 * Compute the assets folder path based on settings
	 */
	computeAssetsFolder(basename: string, outputFolder: string): string {
		const importSettings = this.settings.importSettings;

		let assetsFolder: string;

		switch (importSettings.assetsLocation) {
			case 'same':
				// Images go in same folder as markdown
				assetsFolder = outputFolder;
				break;
			case 'custom':
				// Images go to a custom vault folder
				assetsFolder = importSettings.customAssetsPath;
				if (importSettings.createDocumentSubfolder) {
					assetsFolder = `${assetsFolder}/${basename}`;
				}
				break;
			case 'subfolder':
			default:
				// Images go to a subfolder next to markdown
				const folderName = importSettings.assetsFolderName || '_assets';
				if (outputFolder) {
					assetsFolder = `${outputFolder}/${folderName}`;
				} else {
					assetsFolder = folderName;
				}
				if (importSettings.createDocumentSubfolder) {
					assetsFolder = `${assetsFolder}/${basename}`;
				}
				break;
		}

		return assetsFolder;
	}

	/**
	 * Format an image link based on settings
	 */
	formatImageLink(filename: string, assetsFolder: string, outputFolder: string): string {
		const importSettings = this.settings.importSettings;

		switch (importSettings.imageLinkFormat) {
			case 'markdown-absolute': {
				// Absolute path from vault root
				const absolutePath = assetsFolder ? `${assetsFolder}/${filename}` : filename;
				return `![](/${absolutePath})`;
			}
			case 'markdown-relative': {
				// Relative path from the markdown file's folder. assetsFolder is
				// vault-relative and already includes any document subfolder.
				let relativePath: string;
				if (assetsFolder === outputFolder) {
					relativePath = `./${filename}`;
				} else if (outputFolder && assetsFolder.startsWith(outputFolder + '/')) {
					relativePath = `./${assetsFolder.slice(outputFolder.length + 1)}/${filename}`;
				} else if (!outputFolder && assetsFolder) {
					// Markdown at vault root, assets in a subfolder
					relativePath = `./${assetsFolder}/${filename}`;
				} else {
					// Assets folder is elsewhere in the vault - use a root path
					return `![](/${assetsFolder}/${filename})`;
				}
				return `![](${relativePath})`;
			}
			case 'wikilink':
			default:
				// Obsidian wiki-link format
				return `![[${filename}]]`;
		}
	}

	/**
	 * Save conversion result (markdown + images) to vault
	 */
	/**
	 * Write the converted note and its images. Resolves to the markdown path, or
	 * null when nothing was written, which is what the caller needs before it offers
	 * to delete the source DOCX.
	 */
	async saveConversionResult(
		result: { markdown: string; images: Array<{ filename: string; data: ArrayBuffer; contentType: string }> },
		basename: string,
		outputFolder: string,
		progress?: ProgressNotice
	): Promise<string | null> {
		this.logger.info(`Saving conversion result for ${basename}`);

		// Confirm overwrite up front, before any images are written
		const mdPath = normalizePath(
			outputFolder ? `${outputFolder}/${basename}.md` : `${basename}.md`
		);
		if (!await this.confirmOverwrite(mdPath)) {
			progress?.finish('Import cancelled');
			return null;
		}

		// Compute assets folder based on settings
		const assetsFolder = this.computeAssetsFolder(basename, outputFolder);
		this.logger.debug(`Assets folder: ${assetsFolder}`);

		if (result.images.length > 0) {
			this.logger.info(`Saving ${result.images.length} images to ${assetsFolder}`);

			// Ensure assets folder exists
			const normalizedAssetsPath = normalizePath(assetsFolder);
			if (!await this.app.vault.adapter.exists(normalizedAssetsPath)) {
				await this.app.vault.createFolder(normalizedAssetsPath);
				this.logger.debug(`Created assets folder: ${normalizedAssetsPath}`);
			}

			// Save all images, reporting incremental progress
			for (let i = 0; i < result.images.length; i++) {
				const image = result.images[i];
				const imagePath = normalizePath(`${assetsFolder}/${image.filename}`);
				await this.app.vault.adapter.writeBinary(imagePath, image.data);
				this.logger.debug(`Saved image: ${imagePath}`);
				progress?.update(i + 1, result.images.length);
			}

			this.logger.info(`Extracted ${result.images.length} images to ${assetsFolder}`);
		}

		// Transform image links based on settings
		let markdown = result.markdown;
		if (this.settings.importSettings.imageLinkFormat !== 'wikilink') {
			this.logger.debug('Transforming image links to non-wikilink format');
			for (const image of result.images) {
				const wikiLink = `![[${image.filename}]]`;
				const newLink = this.formatImageLink(image.filename, assetsFolder, outputFolder);
				markdown = markdown.replace(wikiLink, newLink);
				this.logger.debug(`Replaced ${wikiLink} with ${newLink}`);
			}
		}

		// Insert source callout if enabled
		if (this.settings.importSettings.insertSourceCallout) {
			const imageInfo = result.images.length > 0
				? { count: result.images.length, path: assetsFolder }
				: null;
			const sourceCallout = this.createSourceCallout(basename, outputFolder, imageInfo);
			markdown = sourceCallout + '\n\n' + markdown;
			this.logger.debug('Inserted source callout');
		}

		// Auto-apply template if enabled
		if (this.settings.importSettings.autoApplyTemplate) {
			const templateContent = await this.getTemplateForFilename(basename);
			if (templateContent) {
				// Remove Templater syntax from template (we're not running Templater)
				const cleanedTemplate = this.cleanTemplaterSyntax(templateContent);
				markdown = cleanedTemplate + '\n\n---\n\n## Imported Content\n\n' + markdown;
				this.logger.info(`Applied template based on filename: ${basename}`);
			}
		}

		// Save the markdown file (overwrite already confirmed above)
		this.logger.info(`Saving markdown to ${mdPath}`);

		const existingFile = this.app.vault.getAbstractFileByPath(mdPath);
		if (existingFile instanceof TFile) {
			await this.app.vault.modify(existingFile, markdown);
		} else {
			await this.app.vault.create(mdPath, markdown);
		}

		// Open the new file
		const newFile = this.app.vault.getAbstractFileByPath(mdPath);
		if (newFile instanceof TFile) {
			await this.app.workspace.getLeaf().openFile(newFile);
		}

		if (progress) {
			progress.finish(`Converted to ${mdPath}`);
		} else {
			notify(`Converted to ${mdPath}`, 'success');
		}
		this.logger.info(`Conversion complete: ${mdPath}`);

		// Check if Templater is available and trigger it
		await this.triggerTemplater(mdPath);

		return mdPath;
	}

	/**
	 * Attempt to trigger Templater plugin if installed
	 */
	async triggerTemplater(filePath: string) {
		// @ts-ignore - accessing internal plugins
		const templater = this.app.plugins?.plugins?.['templater-obsidian'];

		if (templater?.templater) {
			try {
				const file = this.app.vault.getAbstractFileByPath(filePath);
				if (file instanceof TFile) {
					// Templater API: replace templates in file
					await templater.templater.overwrite_file_commands(file);
					console.log('Templater processed the file');
				}
			} catch (error) {
				console.log('Templater processing skipped:', error.message);
			}
		}
	}

	/**
	 * Create source callout for imported document
	 */
	createSourceCallout(
		basename: string,
		outputFolder: string,
		imageInfo: { count: number; path: string } | null
	): string {
		const importSettings = this.settings.importSettings;
		const calloutType = importSettings.sourceCalloutType || 'note';
		const calloutTitle = importSettings.sourceCalloutTitle || 'Source Document';

		// Build image line
		let imageLine: string;
		if (imageInfo) {
			const relativePath = imageInfo.path.startsWith(outputFolder)
				? './' + imageInfo.path.slice(outputFolder.length + 1)
				: imageInfo.path;
			imageLine = `> **Images**: ${imageInfo.count} extracted to \`${relativePath}\``;
		} else {
			imageLine = `> **Images**: No images extracted`;
		}

		// Build the callout
		const lines = [
			`> [!${calloutType}] ${calloutTitle}`,
			`> This note was converted from a DOCX file.`,
			`> **Local**: [[${basename}.docx]]`,
			`> **SharePoint**: `,
			imageLine
		];

		return lines.join('\n');
	}

	/**
	 * Detect template type from filename and return template content
	 */
	private async getTemplateForFilename(basename: string): Promise<string | null> {
		const { templateBasePath, templateNames } = this.settings.importSettings;

		// Reuse doc-type detection; only howto/procedure/runbook have templates
		const docType = this.detectDocTypeFromName(basename);
		const templateName = docType && docType !== 'faq' ? templateNames[docType] : null;

		if (!templateName) {
			this.logger.debug(`No template match for filename: ${basename}`);
			return null;
		}
		this.logger.debug(`Detected ${docType} template for: ${basename}`);

		const templatePath = `${templateBasePath}/${templateName}`;

		// Try to read the template file
		try {
			const normalizedPath = normalizePath(templatePath);
			if (await this.app.vault.adapter.exists(normalizedPath)) {
				const content = await this.app.vault.adapter.read(normalizedPath);
				return content;
			} else {
				this.logger.warn(`Template file not found: ${normalizedPath}`);
				return null;
			}
		} catch (error) {
			this.logger.error(`Failed to read template: ${templatePath}`, error);
			return null;
		}
	}

	/**
	 * Remove Templater syntax from template content
	 * Since we're not running Templater, we need to clean out the <% %> tags
	 */
	private cleanTemplaterSyntax(content: string): string {
		// Remove Templater execution blocks <%* ... %>
		content = content.replace(/<%\*[\s\S]*?%>/g, '');

		// Replace simple output blocks <%= ... %> with placeholder text
		content = content.replace(/<%=\s*tp\.file\.title\s*%>/g, '[Title]');
		content = content.replace(/<%=\s*tp\.date\.now\([^)]*\)\s*%>/g, new Date().toISOString().split('T')[0]);

		// Replace prompt blocks: the default-value form must run first, or the
		// general pattern consumes everything and the default is never used
		content = content.replace(/<%\s*tp\.system\.prompt\([^)]*,\s*"([^"]*)"\)\s*%>/g, '$1');
		content = content.replace(/<%\s*tp\.system\.prompt\([^)]*\)\s*%>/g, '[Enter value]');

		// Replace cursor blocks
		content = content.replace(/<%\s*tp\.file\.cursor\([^)]*\)\s*%>/g, '');
		content = content.replace(/<%\s*tp\.file\.cursor\(\)\s*%>/g, '');

		// Replace user variables with placeholder
		content = content.replace(/<%\s*tp\.user\.\w+\s*\?\?\s*"([^"]*)"\s*%>/g, '$1');

		// Remove any remaining Templater blocks
		content = content.replace(/<%[^%]*%>/g, '');

		// Clean up any double blank lines created by removals
		content = content.replace(/\n{3,}/g, '\n\n');

		return content;
	}
}
