import { FileView, TFile, WorkspaceLeaf, setIcon } from 'obsidian';
import * as docxPreview from 'docx-preview';
import KBConverterPlugin from '../main';

export const DOCX_VIEW_TYPE = 'kb-docx-view';

export class DocxView extends FileView {
	plugin: KBConverterPlugin;
	previewContainer: HTMLElement;

	constructor(leaf: WorkspaceLeaf, plugin: KBConverterPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return DOCX_VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.file?.basename || 'DOCX Preview';
	}

	async onLoadFile(file: TFile): Promise<void> {
		// Clear container
		this.contentEl.empty();

		// Token container class: this is a surface the plugin owns
		this.contentEl.addClass('kbc-root');
		this.contentEl.addClass('kbc-docx-view');

		// Create toolbar with buttons
		this.createToolbar();

		// Create preview container
		this.previewContainer = this.contentEl.createDiv({ cls: 'kbc-docx-container' });

		// Render DOCX
		await this.renderDocx(file);
	}

	async onUnloadFile(_file: TFile): Promise<void> {
		this.contentEl.empty();
	}

	createToolbar(): void {
		const toolbar = this.contentEl.createDiv({ cls: 'kbc-docx-toolbar' });

		// Obsidian's own button classes, used as-is rather than restyled
		const convertBtn = this.createToolbarButton(toolbar, 'file-input', 'Convert to Markdown', 'mod-cta');
		convertBtn.onclick = () => this.convertToMarkdown();

		const openBtn = this.createToolbarButton(toolbar, 'external-link', 'Open in external app');
		openBtn.onclick = () => this.openExternally();
	}

	/**
	 * Icon plus label in a native button. The icon goes in its own span rather
	 * than on the button itself, because setIcon replaces the element's content.
	 */
	private createToolbarButton(parent: HTMLElement, icon: string, label: string, cls?: string): HTMLButtonElement {
		const button = parent.createEl('button', cls ? { cls } : {});
		setIcon(button.createSpan({ cls: 'kbc-button-icon' }), icon);
		button.createSpan({ text: label });
		return button;
	}

	async renderDocx(file: TFile): Promise<void> {
		try {
			const buffer = await this.app.vault.readBinary(file);
			await docxPreview.renderAsync(buffer, this.previewContainer, undefined, {
				className: 'kbc-docx-body',
				inWrapper: true,
				ignoreWidth: false,
				ignoreHeight: false,
				renderHeaders: true,
				renderFooters: true
			});
		} catch (error) {
			this.plugin.logger.error(`Failed to render DOCX preview: ${file.path}`, error);
			this.showInlineError(`Failed to render preview: ${error.message}`);
		}
	}

	/**
	 * Persistent inline error. Render failures stay on screen until the file is
	 * reloaded, so they use the inline error box rather than a toast that
	 * disappears before the user reads it.
	 */
	private showInlineError(message: string): void {
		const box = this.previewContainer.createDiv({ cls: 'kbc-inline-error' });
		const icon = box.createSpan({ cls: 'kbc-inline-error-icon' });
		setIcon(icon, 'alert-triangle');
		box.createSpan({ text: message });
	}

	async convertToMarkdown(): Promise<void> {
		if (this.file) {
			await this.plugin.convertDocxFromVault(this.file);
		}
	}

	openExternally(): void {
		if (this.file) {
			// Get absolute path and open with system default
			const vaultPath = (this.app.vault.adapter as any).basePath;
			const fullPath = `${vaultPath}/${this.file.path}`;
			// @ts-ignore - electron is available in Obsidian desktop
			require('electron').shell.openPath(fullPath);
		}
	}
}
