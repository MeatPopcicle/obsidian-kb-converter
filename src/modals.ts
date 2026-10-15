/**
 * Shared modal components. Copied from obsidian-ui-kit-demo/src/modals.ts with
 * this plugin's class prefix; moves to obsidian-core-utilities once the shared
 * kit lands there. Modals render outside the plugin's panel subtree, so each one
 * carries the token container class itself (rule 2).
 */
import { App, Modal, Setting } from 'obsidian';

export class ConfirmModal extends Modal {
	private confirmed = false;

	constructor(
		app: App,
		private opts: { title: string; body: string; ctaText: string; danger?: boolean; onConfirm: () => void; onCancel?: () => void }
	) {
		super(app);
	}

	onOpen(): void {
		this.containerEl.addClass('kbc-root');
		this.titleEl.setText(this.opts.title);
		this.contentEl.createEl('p', { text: this.opts.body });
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(this.opts.ctaText).onClick(() => {
					this.confirmed = true;
					this.close();
					this.opts.onConfirm();
				});
				if (this.opts.danger) b.setWarning();
				else b.setCta();
			});
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.confirmed) {
			this.opts.onCancel?.();
		}
	}
}

export class TypedConfirmModal extends Modal {
	constructor(
		app: App,
		private opts: { title: string; body: string; requiredText: string; ctaText: string; onConfirm: () => void }
	) {
		super(app);
	}

	onOpen(): void {
		this.containerEl.addClass('kbc-root');
		this.titleEl.setText(this.opts.title);
		this.contentEl.createEl('p', { text: this.opts.body });
		this.contentEl.createEl('p', { text: `Type "${this.opts.requiredText}" to confirm.`, cls: 'kbc-modal-hint' });
		let confirmBtn: HTMLButtonElement;
		new Setting(this.contentEl).addText((t) => {
			t.setPlaceholder(this.opts.requiredText).onChange((v) => {
				confirmBtn.disabled = v !== this.opts.requiredText;
			});
		});
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
			.addButton((b) => {
				b.setButtonText(this.opts.ctaText).setWarning().onClick(() => {
					this.close();
					this.opts.onConfirm();
				});
				confirmBtn = b.buttonEl;
				confirmBtn.disabled = true;
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
