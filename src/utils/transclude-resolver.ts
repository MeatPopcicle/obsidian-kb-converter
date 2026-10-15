import { App, TFile } from 'obsidian';

/**
 * Resolves Obsidian transclusions (![[note]] and ![[note#section]])
 * Recursively expands embedded note content
 */
export class TranscludeResolver {
	private app: App;
	private cache: Map<string, string> = new Map();
	private resolving: Set<string> = new Set();  // Cycle detection
	private maxDepth: number;

	constructor(app: App, maxDepth: number = 10) {
		this.app = app;
		this.maxDepth = maxDepth;
	}

	/**
	 * Resolve all transclusions in markdown content
	 * @param content - The markdown content to process
	 * @param currentFile - The current file (for relative path resolution)
	 * @param depth - Current recursion depth
	 */
	async resolve(content: string, currentFile?: TFile, depth: number = 0): Promise<string> {
		if (depth >= this.maxDepth) {
			console.warn(`Transclude max depth (${this.maxDepth}) reached`);
			return content;
		}

		// Pattern for note transclusions: ![[note]] or ![[note#section]]
		// Excludes image files by checking extension
		const transcludePattern = /!\[\[([^\]#|]+)(#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;

		let result = content;
		let match;
		const replacements: Array<{ original: string; replacement: string }> = [];

		// Find all transclusions
		while ((match = transcludePattern.exec(content)) !== null) {
			const fullMatch = match[0];
			const noteName = match[1].trim();
			const section = match[2] ? match[2].substring(1).trim() : null;  // Remove leading #

			// Skip image files
			if (this.isImageFile(noteName)) {
				continue;
			}

			// Resolve the transclude
			const replacement = await this.resolveTransclude(noteName, section, currentFile, depth);
			replacements.push({ original: fullMatch, replacement });
		}

		// Apply replacements (function form so "$" sequences in the
		// replacement text are inserted literally, not as replace patterns)
		for (const { original, replacement } of replacements) {
			result = result.replace(original, () => replacement);
		}

		return result;
	}

	/**
	 * Resolve a single transclusion
	 */
	private async resolveTransclude(
		noteName: string,
		section: string | null,
		currentFile?: TFile,
		depth: number = 0
	): Promise<string> {
		// Find the file
		const file = this.findFile(noteName, currentFile);
		if (!file) {
			console.warn(`Transcluded note not found: ${noteName}`);
			return `<!-- Transclude not found: ${noteName} -->`;
		}

		// Check for cycles
		const cacheKey = section ? `${file.path}#${section}` : file.path;
		if (this.resolving.has(cacheKey)) {
			console.warn(`Circular transclude detected: ${cacheKey}`);
			return `<!-- Circular transclude: ${noteName} -->`;
		}

		// Check cache
		if (this.cache.has(cacheKey)) {
			return this.cache.get(cacheKey)!;
		}

		// Mark as resolving (cycle detection)
		this.resolving.add(cacheKey);

		try {
			// Read the file content
			let content = await this.app.vault.read(file);

			// Extract section if specified
			if (section) {
				content = this.extractSection(content, section);
			} else {
				// Remove frontmatter from full file transcludes
				content = this.removeFrontmatter(content);
			}

			// Recursively resolve transcludes in the embedded content
			content = await this.resolve(content, file, depth + 1);

			// Cache the result
			this.cache.set(cacheKey, content);

			return content;
		} catch (error) {
			console.error(`Failed to read transcluded note ${noteName}:`, error);
			return `<!-- Error reading: ${noteName} -->`;
		} finally {
			this.resolving.delete(cacheKey);
		}
	}

	/**
	 * Find a file by name (with or without .md extension)
	 */
	private findFile(noteName: string, currentFile?: TFile): TFile | null {
		// Add .md extension if not present
		const fileName = noteName.endsWith('.md') ? noteName : `${noteName}.md`;

		// Try exact path first
		const exactFile = this.app.vault.getAbstractFileByPath(fileName);
		if (exactFile instanceof TFile) {
			return exactFile;
		}

		// Try relative to current file
		if (currentFile?.parent) {
			const relativePath = `${currentFile.parent.path}/${fileName}`;
			const relativeFile = this.app.vault.getAbstractFileByPath(relativePath);
			if (relativeFile instanceof TFile) {
				return relativeFile;
			}
		}

		// Search vault by filename
		const files = this.app.vault.getMarkdownFiles();
		const baseFileName = fileName.split('/').pop() || fileName;

		// Try exact filename match
		let found = files.find(f => f.name === baseFileName);
		if (found) return found;

		// Try basename match (without extension)
		const baseName = noteName.split('/').pop() || noteName;
		found = files.find(f => f.basename === baseName);
		if (found) return found;

		return null;
	}

	/**
	 * Extract a specific section from markdown content
	 * @param content - Full markdown content
	 * @param section - Section heading to extract
	 */
	private extractSection(content: string, section: string): string {
		const lines = content.split('\n');
		const result: string[] = [];
		let inSection = false;
		let sectionLevel = 0;

		// Normalize section name for matching
		const normalizedSection = section.toLowerCase().replace(/[-_]/g, ' ');

		for (const line of lines) {
			// Check if this is a heading
			const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);

			if (headingMatch) {
				const level = headingMatch[1].length;
				const headingText = headingMatch[2].trim();
				const normalizedHeading = headingText.toLowerCase().replace(/[-_]/g, ' ');

				if (!inSection) {
					// Check if this is the section we're looking for
					if (normalizedHeading === normalizedSection ||
						normalizedHeading.includes(normalizedSection) ||
						normalizedSection.includes(normalizedHeading)) {
						inSection = true;
						sectionLevel = level;
						result.push(line);
					}
				} else {
					// Check if we've reached a heading of same or higher level (end of section)
					if (level <= sectionLevel) {
						break;
					}
					result.push(line);
				}
			} else if (inSection) {
				result.push(line);
			}
		}

		return result.join('\n').trim();
	}

	/**
	 * Remove YAML frontmatter from content
	 */
	private removeFrontmatter(content: string): string {
		const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
		if (frontmatterMatch) {
			return content.substring(frontmatterMatch[0].length);
		}
		return content;
	}

	/**
	 * Check if a filename is an image file
	 */
	private isImageFile(filename: string): boolean {
		const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp', '.ico'];
		const lowerName = filename.toLowerCase();
		return imageExtensions.some(ext => lowerName.endsWith(ext));
	}

	/**
	 * Clear the cache
	 */
	clearCache(): void {
		this.cache.clear();
		this.resolving.clear();
	}
}
