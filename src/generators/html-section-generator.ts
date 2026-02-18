/**
 * Generate HTML for frontmatter sections in KB Preview mode
 * Parallel to frontmatter-sections.ts which generates DOCX
 */

import {
	KBExportFrontmatter,
	DetailedContent,
	FlexibleField,
	ListItem,
	WikiLink,
	UrlLink,
	LabeledGroup,
	RevisionEntry,
	FrontmatterFieldConfig,
	DOCUMENT_FIELD_CONFIGS
} from '../types/document-schemas';

/**
 * Result of HTML section generation
 * Split into sections that go before and after the body content
 */
export interface HtmlSectionsResult {
	before: string;  // Title, Purpose, Scope, Prerequisites, Dependencies
	after: string;   // Related Documents, Revision History
}

/**
 * Options for HTML section generation
 */
export interface GeneratePreviewOptions {
	/**
	 * Set of section keys to skip (e.g., 'purpose', 'scope')
	 * These are sections that already exist in the body and shouldn't be duplicated
	 */
	skipSections?: Set<string>;
}

/**
 * Generate HTML for frontmatter metadata sections
 * Returns sections split into "before body" and "after body"
 *
 * @param frontmatter - The document frontmatter
 * @param options - Optional settings including sections to skip
 */
export function generatePreviewHtml(
	frontmatter: Record<string, unknown>,
	options: GeneratePreviewOptions = {}
): HtmlSectionsResult {
	const beforeParts: string[] = [];
	const afterParts: string[] = [];
	const skipSections = options.skipSections || new Set<string>();

	// Extract kb_export namespace
	const kbExport = frontmatter.kb_export as KBExportFrontmatter | undefined;
	if (!kbExport) {
		// No kb_export namespace - check for flat structure (backwards compatibility)
		if (frontmatter.doc_type || frontmatter.title) {
			return generatePreviewHtmlFlat(frontmatter, skipSections);
		}
		return { before: '', after: '' };
	}

	const docType = kbExport.doc_type || 'howto';

	// Get field configuration for this document type
	const fieldConfig = DOCUMENT_FIELD_CONFIGS[docType] || DOCUMENT_FIELD_CONFIGS.howto;

	// Generate title if present (goes in "before")
	if (kbExport.title) {
		beforeParts.push(renderHeading(kbExport.title, 1));
	}

	// Generate "before body" sections (skip those already in body)
	for (const config of fieldConfig.before) {
		// Skip if this section exists in body
		if (skipSections.has(config.key)) continue;

		const value = kbExport[config.key as keyof KBExportFrontmatter];
		if (value === undefined || value === null) continue;

		beforeParts.push(renderHeading(config.label, config.headingLevel));
		beforeParts.push(renderField(config, value));
	}

	// Generate "after body" sections (skip those already in body)
	for (const config of fieldConfig.after) {
		// Skip if this section exists in body
		if (skipSections.has(config.key)) continue;

		const value = kbExport[config.key as keyof KBExportFrontmatter];
		if (value === undefined || value === null) continue;

		afterParts.push(renderHeading(config.label, config.headingLevel));
		afterParts.push(renderField(config, value));
	}

	// Render revision history as table at the end (if present)
	if (kbExport.revision_history && kbExport.revision_history.length > 0) {
		afterParts.push(renderHeading('Revision History', 2));
		afterParts.push(renderRevisionHistoryTable(kbExport.revision_history));
	}

	return {
		before: beforeParts.join('\n'),
		after: afterParts.join('\n')
	};
}

/**
 * Backwards compatibility - handle flat frontmatter structure
 */
function generatePreviewHtmlFlat(
	frontmatter: Record<string, unknown>,
	skipSections: Set<string> = new Set()
): HtmlSectionsResult {
	const beforeParts: string[] = [];
	const afterParts: string[] = [];

	const docType = (frontmatter.doc_type as string) || 'howto';
	const fieldConfig = DOCUMENT_FIELD_CONFIGS[docType] || DOCUMENT_FIELD_CONFIGS.howto;

	// Generate title if present
	if (frontmatter.title) {
		beforeParts.push(renderHeading(frontmatter.title as string, 1));
	}

	// Process "before" fields (skip those already in body)
	for (const config of fieldConfig.before) {
		if (skipSections.has(config.key)) continue;

		const value = frontmatter[config.key];
		if (value === undefined || value === null || value === '') continue;

		beforeParts.push(renderHeading(config.label, config.headingLevel));
		beforeParts.push(renderFlexibleField(value as FlexibleField));
	}

	// Process "after" fields (skip those already in body)
	for (const config of fieldConfig.after) {
		if (skipSections.has(config.key)) continue;

		const value = frontmatter[config.key];
		if (value === undefined || value === null || value === '') continue;

		afterParts.push(renderHeading(config.label, config.headingLevel));
		afterParts.push(renderFlexibleField(value as FlexibleField));
	}

	return {
		before: beforeParts.join('\n'),
		after: afterParts.join('\n')
	};
}

/**
 * Render a field based on its configuration
 */
function renderField(config: FrontmatterFieldConfig, value: unknown): string {
	switch (config.renderType) {
		case 'flexible':
			return renderFlexibleField(value as FlexibleField);
		default:
			return '';
	}
}

/**
 * Render a heading
 */
function renderHeading(text: string, level: number): string {
	return `<h${level} class="kb-preview-h${level}">${escapeHtml(text)}</h${level}>`;
}

/**
 * Check if an object is a DetailedContent (summary + labeled groups)
 */
function isDetailedContent(obj: unknown): obj is DetailedContent {
	return typeof obj === 'object' && obj !== null && 'summary' in obj && 'details' in obj;
}

/**
 * Check if an object is a WikiLink
 */
function isWikiLink(obj: unknown): obj is WikiLink {
	return typeof obj === 'object' && obj !== null && 'link' in obj && !('url' in obj);
}

/**
 * Check if an object is a UrlLink
 */
function isUrlLink(obj: unknown): obj is UrlLink {
	return typeof obj === 'object' && obj !== null && 'url' in obj && 'title' in obj;
}

/**
 * Check if an object is a LabeledGroup
 */
function isLabeledGroup(obj: unknown): obj is LabeledGroup {
	return typeof obj === 'object' && obj !== null && 'label' in obj && 'items' in obj;
}

/**
 * Check if a value is a ListItem (string, WikiLink, or UrlLink)
 */
function isListItem(value: unknown): value is ListItem {
	return typeof value === 'string' || isWikiLink(value) || isUrlLink(value);
}

/**
 * Format a ListItem as HTML
 */
function formatListItem(item: ListItem): string {
	if (typeof item === 'string') {
		return escapeHtml(item);
	}
	if (isUrlLink(item)) {
		return `<a href="${escapeHtml(item.url)}" class="kb-preview-link external-link">${escapeHtml(item.title)}</a>`;
	}
	// WikiLink - render as internal link style
	const displayText = item.title || item.link;
	return `<span class="kb-preview-wikilink">${escapeHtml(displayText)}</span>`;
}

/**
 * Render a flexible field - handles four forms:
 * - DetailedContent: paragraph + labeled sub-sections
 * - string: renders as paragraph
 * - ListItem[]: renders as bullet list
 * - LabeledGroup[]: renders as labeled sub-sections (bold label + items)
 */
function renderFlexibleField(value: FlexibleField): string {
	// Form 4: DetailedContent → paragraph + labeled groups (check before array)
	if (isDetailedContent(value)) {
		const parts: string[] = [];
		parts.push(`<p class="kb-preview-paragraph">${escapeHtml(value.summary)}</p>`);
		for (const group of value.details) {
			parts.push(`<div class="kb-preview-group">`);
			parts.push(`<p class="kb-preview-label">${escapeHtml(group.label)}:</p>`);
			parts.push('<ul class="kb-preview-list">');
			for (const item of group.items) {
				if (isListItem(item)) {
					parts.push(`<li class="kb-preview-list-item">${formatListItem(item)}</li>`);
				}
			}
			parts.push('</ul>');
			parts.push('</div>');
		}
		return parts.join('\n');
	}

	// Form 1: Simple string → paragraph
	if (typeof value === 'string') {
		return `<p class="kb-preview-paragraph">${escapeHtml(value)}</p>`;
	}

	// Form 2 & 3: Array - check first element to determine type
	if (Array.isArray(value) && value.length > 0) {
		// Form 3: LabeledGroup[] → labeled sub-sections
		if (isLabeledGroup(value[0])) {
			const parts: string[] = [];
			for (const group of value as LabeledGroup[]) {
				parts.push(`<div class="kb-preview-group">`);
				parts.push(`<p class="kb-preview-label">${escapeHtml(group.label)}:</p>`);
				parts.push('<ul class="kb-preview-list">');
				for (const item of group.items) {
					if (isListItem(item)) {
						parts.push(`<li class="kb-preview-list-item">${formatListItem(item)}</li>`);
					}
				}
				parts.push('</ul>');
				parts.push('</div>');
			}
			return parts.join('\n');
		}

		// Form 2: ListItem[] → simple bullet list
		const parts: string[] = ['<ul class="kb-preview-list">'];
		for (const item of value) {
			if (isListItem(item)) {
				parts.push(`<li class="kb-preview-list-item">${formatListItem(item)}</li>`);
			}
		}
		parts.push('</ul>');
		return parts.join('\n');
	}

	return '';
}

/**
 * Create revision history table
 */
function renderRevisionHistoryTable(history: RevisionEntry[]): string {
	const parts: string[] = [];

	parts.push('<table class="kb-preview-table">');
	parts.push('<thead>');
	parts.push('<tr>');
	parts.push('<th>Version</th>');
	parts.push('<th>Date</th>');
	parts.push('<th>Author</th>');
	parts.push('<th>Description</th>');
	parts.push('</tr>');
	parts.push('</thead>');
	parts.push('<tbody>');

	for (const entry of history) {
		parts.push('<tr>');
		parts.push(`<td>${escapeHtml(entry.version)}</td>`);
		parts.push(`<td>${escapeHtml(entry.date)}</td>`);
		parts.push(`<td>${escapeHtml(entry.author)}</td>`);
		parts.push(`<td>${escapeHtml(entry.description || '')}</td>`);
		parts.push('</tr>');
	}

	parts.push('</tbody>');
	parts.push('</table>');

	return parts.join('\n');
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#039;');
}
