/**
 * Shared feedback wrapper. Copied from obsidian-ui-kit-demo/src/notify.ts;
 * moves to obsidian-core-utilities once the shared kit lands there.
 */
import { Notice } from 'obsidian';

const PREFIX: Record<string, string> = { success: '✓ ', error: '✗ ', info: '' };

export function notify(message: string, kind: 'success' | 'error' | 'info' = 'info'): void {
	new Notice(PREFIX[kind] + message, kind === 'error' ? 8000 : 4000);
}

export interface ProgressNotice {
	update(done: number, total: number): void;
	finish(message: string): void;
	fail(message: string): void;
}

export function notifyProgress(label: string): ProgressNotice {
	const notice = new Notice(`${label}…`, 0);
	return {
		update(done: number, total: number): void {
			notice.setMessage(`${label}: ${done}/${total}`);
		},
		finish(message: string): void {
			notice.setMessage(`✓ ${message}`);
			window.setTimeout(() => notice.hide(), 2000);
		},
		fail(message: string): void {
			notice.setMessage(`✗ ${message}`);
			window.setTimeout(() => notice.hide(), 8000);
		},
	};
}
