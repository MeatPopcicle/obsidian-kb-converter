import { App, Modal, Notice, Plugin, TFile, TFolder, normalizePath, MarkdownView, setIcon } from 'obsidian';
import { KBConverterSettings, DEFAULT_SETTINGS, KBConverterSettingTab } from './settings';
import { parseMarkdown } from './parsers/markdown-parser';
import { DocxGenerator } from './generators/docx-generator';
import { VaultImageResolver } from './utils/image-resolver';
import { TranscludeResolver } from './utils/transclude-resolver';
import { DocxToMdConverter } from './converters/docx-to-md';
import { Logger } from './utils/logger';
import { DocxView, DOCX_VIEW_TYPE } from './views/docx-view';
import { generatePreviewHtml } from './generators/html-section-generator';
import { extractKBSections, ExtractedSections, findKBSectionHeadings, KB_FIELD_LABELS } from './utils/section-extractor';
import { DOCUMENT_FIELD_CONFIGS, KBExportFrontmatter } from './types/document-schemas';
import { stringify as stringifyYaml } from 'yaml';

// Type for accessing extracted section fields by key
type ExtractedSectionsFields = Pick<ExtractedSections, 'purpose' | 'scope' | 'prerequisites' | 'dependencies' | 'related_documents'>;

export default class KBConverterPlugin extends Plugin {
	settings: KBConverterSettings;
	logger: Logger;

	// KB Preview state - tracks which files have KB Preview enabled
	private kbPreviewEnabled: Map<string, boolean> = new Map();

	async onload() {
		await this.loadSettings();

		// Initialize logger
		this.logger = new Logger(this.app);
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
				this.logger.clear();
				new Notice('Log file cleared');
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
							.setIcon('file-output')
							.onClick(() => this.exportToDocx(file));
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
							.setIcon('file-input')
							.onClick(() => this.convertDocxFromVault(file));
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
						this.toggleKBPreview(view.file.path);
						// Update toggle button state
						const toggleBtn = view.containerEl.querySelector('.kb-preview-toggle') as HTMLElement;
						if (toggleBtn) {
							this.updateToggleState(toggleBtn, view.file.path);
						}
						// Force re-render
						view.previewMode?.rerender(true);
					}
					return true;
				}
				return false;
			}
		});

		this.logger.info('KB Converter plugin loaded successfully');
	}

	onunload() {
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
		const headerEl = view.containerEl.querySelector('.view-actions');
		if (!headerEl) {
			this.logger.debug('[KB Preview] No view-actions found');
			return;
		}

		// Check if this file has kb_export in frontmatter
		const file = view.file;
		if (!file) {
			this.logger.debug('[KB Preview] No file in view');
			return;
		}

		const cache = this.app.metadataCache.getFileCache(file);
		const hasKbExport = cache?.frontmatter?.kb_export !== undefined;

		// Remove existing toggle if file doesn't have kb_export
		const existingToggle = headerEl.querySelector('.kb-preview-toggle');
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

		const toggleBtn = createEl('button', {
			cls: 'kb-preview-toggle clickable-icon view-action',
			attr: { 'aria-label': 'Toggle KB Preview' }
		});
		setIcon(toggleBtn, 'file-text');

		// Set initial state
		if (view.file) {
			this.updateToggleState(toggleBtn, view.file.path);
		}

		toggleBtn.addEventListener('click', async (e) => {
			e.preventDefault();
			e.stopPropagation();

			this.logger.debug('[KB Preview] Button click event fired');

			if (!view.file) {
				this.logger.debug('[KB Preview] No file in view');
				return;
			}

			const filePath = view.file.path;
			const willEnable = !this.isKBPreviewEnabled(filePath);
			const currentMode = view.getMode();

			this.logger.debug('[KB Preview] Button clicked', { willEnable, currentMode, filePath });

			this.toggleKBPreview(filePath);
			this.updateToggleState(toggleBtn, filePath);

			if (!willEnable) {
				// Disabling - clean up
				this.cleanupKBPreview(filePath, view);
				return;
			}

			// If enabling KB Preview and we're in edit mode, switch to reading mode first
			if (currentMode === 'source') {
				this.logger.debug('[KB Preview] Switching to reading mode');
				const state = view.leaf.getViewState();
				state.state.mode = 'preview';
				await view.leaf.setViewState(state);
				// Longer delay when switching modes
				setTimeout(() => {
					this.injectKBPreviewDirectly(view, filePath);
				}, 200);
			} else if (willEnable) {
				// Already in reading mode, inject after short delay
				this.logger.debug('[KB Preview] Will inject after delay', { filePath });
				setTimeout(() => {
					this.injectKBPreviewDirectly(view, filePath);
				}, 100);
			}
		});

		// Insert at the beginning of view-actions
		headerEl.insertBefore(toggleBtn, headerEl.firstChild);
		this.logger.debug('[KB Preview] Toggle button added');
	}

	/**
	 * Update toggle button visual state
	 */
	private updateToggleState(toggleBtn: HTMLElement, filePath: string): void {
		const isEnabled = this.isKBPreviewEnabled(filePath);
		toggleBtn.toggleClass('is-active', isEnabled);
		toggleBtn.setAttribute('aria-label', isEnabled ? 'KB Preview: On' : 'KB Preview: Off');
	}

	/**
	 * Inject KB Preview sections into reading view
	 * Only injects once per preview view using data attribute tracking
	 * Uses requestAnimationFrame to defer injection until DOM is ready
	 */
	private injectKBPreviewSections(
		element: HTMLElement,
		frontmatter: Record<string, unknown>,
		filePath: string
	): void {
		// Find the root preview sizer (not section - there are multiple sections)
		const previewSizer = element.closest('.markdown-preview-sizer');
		if (!previewSizer) {
			this.logger.debug('[KB Preview] No preview sizer found', { file: filePath });
			return;
		}

		// Check if we already scheduled/injected using a data attribute
		if (previewSizer.hasAttribute('data-kb-preview-injected')) {
			this.logger.debug('[KB Preview] Already injected', { file: filePath });
			return;
		}

		// Mark as pending injection (prevent duplicate scheduling)
		previewSizer.setAttribute('data-kb-preview-injected', 'true');

		this.logger.debug('[KB Preview] Scheduling injection', { file: filePath });

		// Defer injection to allow DOM to be fully constructed
		requestAnimationFrame(() => {
			// Double-check we haven't already inserted containers
			if (previewSizer.querySelector('.kb-preview-before')) {
				this.logger.debug('[KB Preview] Containers already exist', { file: filePath });
				return;
			}

			const { before, after } = generatePreviewHtml(frontmatter);
			this.logger.debug('[KB Preview] Generated HTML', {
				file: filePath,
				beforeLength: before.length,
				afterLength: after.length,
				beforePreview: before.substring(0, 300),
				afterPreview: after.substring(0, 300)
			});

			// Find the first and last content sections (avoiding virtual scroll pushers)
			const sections = previewSizer.querySelectorAll('.markdown-preview-section');
			this.logger.debug('[KB Preview] Found sections', { file: filePath, count: sections.length });

			if (sections.length === 0) {
				this.logger.debug('[KB Preview] No sections found, retrying...', { file: filePath });
				// Retry after another frame if sections aren't ready
				requestAnimationFrame(() => {
					const retrySections = previewSizer.querySelectorAll('.markdown-preview-section');
					this.logger.debug('[KB Preview] Retry found sections', { file: filePath, count: retrySections.length });
					this.doInjection(previewSizer as HTMLElement, retrySections, before, after, filePath);
				});
				return;
			}

			this.doInjection(previewSizer as HTMLElement, sections, before, after, filePath);
		});
	}

	/**
	 * Actually perform the DOM injection
	 */
	private doInjection(
		previewSizer: HTMLElement,
		sections: NodeListOf<Element>,
		before: string,
		after: string,
		filePath: string
	): void {
		if (sections.length === 0) {
			this.logger.debug('[KB Preview] Still no sections, giving up', { file: filePath });
			return;
		}

		this.logger.debug('[KB Preview] Performing injection', {
			file: filePath,
			sectionCount: sections.length,
			firstSectionClass: sections[0].className,
			parentNodeType: sections[0].parentNode?.nodeName
		});

		if (before) {
			const beforeContainer = createDiv({ cls: 'kb-preview-before' });
			beforeContainer.innerHTML = before;
			// Insert before the first content section
			const inserted = sections[0].parentNode?.insertBefore(beforeContainer, sections[0]);
			this.logger.debug('[KB Preview] Inserted before container', {
				file: filePath,
				success: !!inserted,
				containerInDOM: previewSizer.contains(beforeContainer)
			});
		}

		if (after) {
			const afterContainer = createDiv({ cls: 'kb-preview-after' });
			afterContainer.innerHTML = after;
			// Insert after the last content section
			const lastSection = sections[sections.length - 1];
			const inserted = lastSection.parentNode?.insertBefore(afterContainer, lastSection.nextSibling);
			this.logger.debug('[KB Preview] Inserted after container', {
				file: filePath,
				success: !!inserted,
				containerInDOM: previewSizer.contains(afterContainer)
			});
		}

		this.logger.debug('[KB Preview] Injection complete', { file: filePath });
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
			if (h2.closest('.kb-preview-before') || h2.closest('.kb-preview-after')) {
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
		previewSizer.querySelector('.kb-preview-before')?.remove();
		previewSizer.querySelector('.kb-preview-after')?.remove();

		if (before) {
			const beforeContainer = document.createElement('div');
			beforeContainer.className = 'kb-preview-before';
			beforeContainer.innerHTML = before;
			previewSizer.insertBefore(beforeContainer, previewSizer.firstChild);
			this.logger.debug('[KB Preview] Inserted before container', { file: filePath });
		}

		if (after) {
			const afterContainer = document.createElement('div');
			afterContainer.className = 'kb-preview-after';
			afterContainer.innerHTML = after;
			previewSizer.appendChild(afterContainer);
			this.logger.debug('[KB Preview] Inserted after container', { file: filePath });
		}
	}

	/**
	 * Hide preamble: the H1 title and any content before the first heading
	 * In KB docs, content between H1 and first section heading is typically
	 * navigation links and intro prose already covered by frontmatter sections
	 */
	private hidePreamble(previewSizer: HTMLElement, filePath: string): void {
		// Find the first H1 in body content (not in our injected containers)
		const h1 = previewSizer.querySelector('h1:not(.kb-preview-before h1)');
		if (!h1) {
			this.logger.debug('[KB Preview] No H1 found to hide', { file: filePath });
			return;
		}

		// Hide the H1 itself
		(h1 as HTMLElement).classList.add('kb-preview-hidden');
		this.logger.debug('[KB Preview] Hidden H1', { file: filePath, text: h1.textContent?.substring(0, 50) });

		// Walk siblings after the H1's container, hiding until we hit an element with a heading
		// The H1 might be directly in previewSizer or inside a .markdown-preview-section
		let current: Element | null = h1.closest('.markdown-preview-section') || h1;
		current = current.nextElementSibling;

		while (current) {
			// Stop if we hit our injected containers
			if (current.classList.contains('kb-preview-before') || current.classList.contains('kb-preview-after')) {
				current = current.nextElementSibling;
				continue;
			}

			// Stop if this element contains a heading
			if (current.querySelector('h1, h2, h3, h4, h5, h6') || /^H[1-6]$/.test(current.tagName)) {
				break;
			}

			(current as HTMLElement).classList.add('kb-preview-hidden');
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

		const observer = new MutationObserver((mutations) => {
			// Check if our containers were removed
			const hasBefore = previewSizer.querySelector('.kb-preview-before');
			const hasAfter = previewSizer.querySelector('.kb-preview-after');

			if (!hasBefore || !hasAfter) {
				// Only re-inject if KB Preview is still enabled for this file
				if (this.isKBPreviewEnabled(filePath)) {
					this.logger.debug('[KB Preview] Re-injecting after scroll', { file: filePath });
					this.performInjection(previewSizer, before, after, filePath);
					this.hidePreamble(previewSizer, filePath);
				}
			}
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
		view.containerEl.querySelector('.kb-preview-before')?.remove();
		view.containerEl.querySelector('.kb-preview-after')?.remove();

		// Unhide preamble elements
		view.containerEl.querySelectorAll('.kb-preview-hidden').forEach(el => {
			el.classList.remove('kb-preview-hidden');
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
				new Notice('Error: Frontmatter YAML appears to be malformed. Please fix the YAML syntax first.', 8000);
				return;
			}

			// Get existing kb_export or create new one
			const existingKbExport = (frontmatter?.kb_export as KBExportFrontmatter) || {};

			// Determine doc_type - detect from filename, fallback to existing
			// Filename detection takes precedence since it's more reliable
			const detectedDocType = this.detectDocType(file.basename);
			const docType = detectedDocType !== 'howto' ? detectedDocType : (existingKbExport.doc_type || 'howto');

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
			new Notice(`KB Notes processed: ${extractedCount} section(s) extracted to frontmatter`);
			this.logger.info(`KB Notes processed: ${extractedCount} sections extracted`, {
				extracted: Array.from(extracted.foundInBody)
			});

		} catch (error) {
			this.logger.error('Failed to process KB Notes', error);
			new Notice(`Failed to process KB Notes: ${error.message}`);
		}
	}

	/**
	 * Detect document type from filename or title
	 */
	private detectDocType(basename: string): 'howto' | 'procedure' | 'faq' | 'runbook' {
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

		// Default
		return 'howto';
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async exportToDocx(file: TFile) {
		this.logger.info(`Export to DOCX initiated: ${file.path}`);
		new Notice(`Exporting ${file.name} to DOCX...`);

		try {
			// Read markdown content
			this.logger.debug('Reading markdown content...');
			let content = await this.app.vault.read(file);
			this.logger.debug(`Content length: ${content.length} chars`);

			// 1. Resolve transcludes (![[note]] and ![[note#section]])
			const transcludeResolver = new TranscludeResolver(this.app);
			content = await transcludeResolver.resolve(content, file);
			this.logger.debug(`Content after transclude resolution: ${content.length} chars`);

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
			const fileExists = await this.app.vault.adapter.exists(outputPath);

			const saveFile = async () => {
				await this.app.vault.adapter.writeBinary(outputPath, Buffer.from(docxBuffer));
				new Notice(`Exported to ${outputPath}`);
			};

			if (fileExists) {
				new ConfirmModal(
					this.app,
					`File "${outputPath}" already exists. Overwrite?`,
					saveFile,
					() => new Notice('Export cancelled')
				).open();
			} else {
				await saveFile();
			}

		} catch (error) {
			console.error('Export failed:', error);
			new Notice(`Export failed: ${error.message}`);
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
			new Notice(`Importing ${file.name}...`);

			try {
				// Read the file as ArrayBuffer
				this.logger.debug('Reading file as ArrayBuffer...');
				const buffer = await file.arrayBuffer();
				this.logger.debug(`File read complete, buffer size: ${buffer.byteLength}`);

				const basename = file.name.replace(/\.docx$/i, '');

				// Convert DOCX to Markdown
				const converter = new DocxToMdConverter(this.logger);
				const result = await converter.convert(buffer, basename);

				// Determine output location
				const activeFile = this.app.workspace.getActiveFile();
				const outputFolder = activeFile?.parent?.path || '';
				this.logger.info(`Output folder: ${outputFolder || '(vault root)'}`);

				// Save result
				await this.saveConversionResult(result, basename, outputFolder);

			} catch (error) {
				this.logger.error('Import failed', error);
				new Notice(`Import failed: ${error.message}`);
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
		new Notice(`Converting ${file.name}...`);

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
			await this.saveConversionResult(result, basename, outputFolder);

			// Delete source if enabled
			if (this.settings.importSettings.deleteSourceAfterConversion) {
				await this.app.vault.delete(file);
				this.logger.info(`Deleted source file: ${file.path}`);
			}

		} catch (error) {
			this.logger.error('Conversion failed', error);
			new Notice(`Conversion failed: ${error.message}`);
		}
	}

	/**
	 * Compute the assets folder path based on settings
	 */
	private computeAssetsFolder(basename: string, outputFolder: string): string {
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
	private formatImageLink(filename: string, assetsFolder: string, outputFolder: string): string {
		const importSettings = this.settings.importSettings;

		switch (importSettings.imageLinkFormat) {
			case 'markdown-absolute':
				// Absolute path from vault root
				const absolutePath = assetsFolder ? `${assetsFolder}/${filename}` : filename;
				return `![](/${absolutePath})`;
			case 'markdown-relative':
				// Relative path from markdown file location
				let relativePath: string;
				if (importSettings.assetsLocation === 'same') {
					relativePath = `./${filename}`;
				} else if (importSettings.assetsLocation === 'custom') {
					// Need to compute relative path from outputFolder to custom path
					// For simplicity, use absolute-style relative path
					relativePath = assetsFolder ? `./${assetsFolder}/${filename}` : `./${filename}`;
				} else {
					// subfolder - relative to markdown location
					const folderName = importSettings.assetsFolderName || '_assets';
					if (importSettings.createDocumentSubfolder) {
						relativePath = `./${folderName}/${filename.split('-')[0]}/${filename}`;
					} else {
						relativePath = `./${folderName}/${filename}`;
					}
				}
				return `![](${relativePath})`;
			case 'wikilink':
			default:
				// Obsidian wiki-link format
				return `![[${filename}]]`;
		}
	}

	/**
	 * Save conversion result (markdown + images) to vault
	 */
	async saveConversionResult(
		result: { markdown: string; images: Array<{ filename: string; data: ArrayBuffer; contentType: string }> },
		basename: string,
		outputFolder: string
	) {
		this.logger.info(`Saving conversion result for ${basename}`);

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

			// Save all images
			for (const image of result.images) {
				const imagePath = normalizePath(`${assetsFolder}/${image.filename}`);
				await this.app.vault.adapter.writeBinary(
					imagePath,
					Buffer.from(image.data)
				);
				this.logger.debug(`Saved image: ${imagePath}`);
			}

			new Notice(`Extracted ${result.images.length} images to ${assetsFolder}`);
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

		// Save the markdown file
		const mdPath = normalizePath(
			outputFolder ? `${outputFolder}/${basename}.md` : `${basename}.md`
		);

		this.logger.info(`Saving markdown to ${mdPath}`);

		// Check if file already exists
		if (await this.app.vault.adapter.exists(mdPath)) {
			this.logger.warn(`File already exists: ${mdPath}, will overwrite`);
			const existingFile = this.app.vault.getAbstractFileByPath(mdPath);
			if (existingFile instanceof TFile) {
				await this.app.vault.modify(existingFile, markdown);
			}
		} else {
			await this.app.vault.create(mdPath, markdown);
		}

		// Open the new file
		const newFile = this.app.vault.getAbstractFileByPath(mdPath);
		if (newFile instanceof TFile) {
			await this.app.workspace.getLeaf().openFile(newFile);
		}

		new Notice(`Converted to ${mdPath}`);
		this.logger.info(`Conversion complete: ${mdPath}`);

		// Check if Templater is available and trigger it
		await this.triggerTemplater(mdPath);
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
	 * Find an image file anywhere in the vault by filename
	 */
	async findImage(filename: string): Promise<TFile | null> {
		const files = this.app.vault.getFiles();
		return files.find(f => f.name === filename) || null;
	}

	/**
	 * Get the binary content of an image file
	 */
	async getImageBuffer(file: TFile): Promise<ArrayBuffer> {
		return await this.app.vault.readBinary(file);
	}

	/**
	 * Create source callout for imported document
	 */
	private createSourceCallout(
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
		const lowerName = basename.toLowerCase();
		const { templateBasePath, templateNames } = this.settings.importSettings;

		let templateName: string | null = null;

		// Check for keywords in filename
		if (lowerName.includes('how-to') || lowerName.includes('howto') || lowerName.includes('how to')) {
			templateName = templateNames.howto;
			this.logger.debug(`Detected How-To template for: ${basename}`);
		} else if (lowerName.includes('procedure')) {
			templateName = templateNames.procedure;
			this.logger.debug(`Detected Procedure template for: ${basename}`);
		} else if (lowerName.includes('runbook')) {
			templateName = templateNames.runbook;
			this.logger.debug(`Detected Runbook template for: ${basename}`);
		}

		if (!templateName) {
			this.logger.debug(`No template match for filename: ${basename}`);
			return null;
		}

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

		// Replace prompt blocks with placeholder
		content = content.replace(/<%\s*tp\.system\.prompt\([^)]*\)\s*%>/g, '[Enter value]');
		content = content.replace(/<%\s*tp\.system\.prompt\([^)]*,\s*"([^"]*)"\)\s*%>/g, '$1');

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

/**
 * Simple confirmation modal for overwrite prompts
 */
class ConfirmModal extends Modal {
	private message: string;
	private onConfirm: () => void;
	private onCancel: () => void;

	constructor(app: App, message: string, onConfirm: () => void, onCancel: () => void) {
		super(app);
		this.message = message;
		this.onConfirm = onConfirm;
		this.onCancel = onCancel;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.createEl('p', { text: this.message });

		const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

		buttonContainer.createEl('button', { text: 'Cancel' })
			.addEventListener('click', () => {
				this.close();
				this.onCancel();
			});

		const confirmBtn = buttonContainer.createEl('button', {
			text: 'Overwrite',
			cls: 'mod-warning'
		});
		confirmBtn.addEventListener('click', () => {
			this.close();
			this.onConfirm();
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}
