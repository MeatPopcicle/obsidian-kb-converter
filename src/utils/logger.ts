import { App, normalizePath } from 'obsidian';

// Trim the log file back to this many lines when it exceeds MAX_LOG_LINES
const KEEP_LOG_LINES = 5000;
const MAX_LOG_LINES = 6000;
// How many append batches between size checks
const TRIM_CHECK_INTERVAL = 200;

export class Logger {
	private app: App;
	private logPath: string;
	private queue: string[] = [];
	private writing = false;
	private fileReady = false;
	private appendsSinceTrimCheck = 0;
	private debugEnabled = false;

	/**
	 * @param pluginDir - the plugin's actual folder (manifest.dir), so the log
	 * lands next to the plugin regardless of what the folder/symlink is named
	 */
	constructor(app: App, pluginDir?: string) {
		this.app = app;
		const dir = pluginDir || '.obsidian/plugins/kb-converter';
		this.logPath = normalizePath(`${dir}/kb-converter.log`);
	}

	private timestamp(): string {
		return new Date().toISOString();
	}

	private formatMessage(level: string, message: string, data?: any): string {
		let logLine = `[${this.timestamp()}] [${level}] ${message}`;
		if (data !== undefined) {
			if (data instanceof Error) {
				logLine += `\n  Error: ${data.message}\n  Stack: ${data.stack}`;
			} else if (typeof data === 'object') {
				try {
					logLine += `\n  Data: ${JSON.stringify(data, null, 2)}`;
				} catch {
					logLine += `\n  Data: [Unable to stringify]`;
				}
			} else {
				logLine += `\n  Data: ${data}`;
			}
		}
		return logLine;
	}

	info(message: string, data?: any) {
		console.log(`[KB-Converter] ${message}`, data !== undefined ? data : '');
		this.enqueue(this.formatMessage('INFO', message, data));
	}

	warn(message: string, data?: any) {
		console.warn(`[KB-Converter] ${message}`, data !== undefined ? data : '');
		this.enqueue(this.formatMessage('WARN', message, data));
	}

	error(message: string, error?: any) {
		console.error(`[KB-Converter] ${message}`, error !== undefined ? error : '');
		this.enqueue(this.formatMessage('ERROR', message, error));
	}

	/**
	 * Enable or disable debug output. Info/warn/error always log; debug is
	 * gated so normal use does not fill the log with preview/scroll chatter.
	 */
	setDebugEnabled(enabled: boolean) {
		this.debugEnabled = enabled;
	}

	debug(message: string, data?: any) {
		if (!this.debugEnabled) return;
		console.log(`[KB-Converter DEBUG] ${message}`, data !== undefined ? data : '');
		this.enqueue(this.formatMessage('DEBUG', message, data));
	}

	/**
	 * Queue a line and kick off the writer. Appends are batched and serialized:
	 * one write loop drains the queue so concurrent log calls never interleave
	 * partial writes, and each batch is a single adapter.append (no read-rewrite).
	 */
	private enqueue(line: string) {
		this.queue.push(line);
		void this.processQueue();
	}

	private async processQueue(): Promise<void> {
		if (this.writing) return;
		this.writing = true;
		try {
			if (!this.fileReady) {
				if (!await this.app.vault.adapter.exists(this.logPath)) {
					await this.app.vault.adapter.write(this.logPath, '');
				}
				this.fileReady = true;
			}
			while (this.queue.length > 0) {
				const batch = this.queue.splice(0, this.queue.length).join('\n') + '\n';
				await this.app.vault.adapter.append(this.logPath, batch);
				this.appendsSinceTrimCheck++;
			}
			if (this.appendsSinceTrimCheck >= TRIM_CHECK_INTERVAL) {
				this.appendsSinceTrimCheck = 0;
				await this.trimIfNeeded();
			}
		} catch (e) {
			// Can't log logging errors, just console
			console.error('[KB-Converter] Failed to write log file:', e);
		} finally {
			this.writing = false;
		}
		// Lines enqueued while trimming (writing flag still set) need another pass
		if (this.queue.length > 0) {
			void this.processQueue();
		}
	}

	/**
	 * Keep the log file bounded. Only runs every TRIM_CHECK_INTERVAL batches,
	 * so the full read-rewrite cost is amortized instead of paid per log call.
	 */
	private async trimIfNeeded(): Promise<void> {
		const content = await this.app.vault.adapter.read(this.logPath);
		const lines = content.split('\n');
		if (lines.length > MAX_LOG_LINES) {
			const trimmed = lines.slice(-KEEP_LOG_LINES).join('\n');
			await this.app.vault.adapter.write(this.logPath, trimmed);
		}
	}

	async clear() {
		try {
			this.queue = [];
			await this.app.vault.adapter.write(this.logPath, '');
			this.fileReady = true;
			console.log('[KB-Converter] Log file cleared');
		} catch (e) {
			console.error('[KB-Converter] Failed to clear log file:', e);
		}
	}

	getLogPath(): string {
		return this.logPath;
	}
}
