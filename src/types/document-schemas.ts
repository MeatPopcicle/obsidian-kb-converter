/**
 * Document schema types for frontmatter-based export
 * All KB export fields live under the `kb_export` namespace
 */

/**
 * A wiki-link reference (internal document)
 */
export interface WikiLink {
	link: string;
	title?: string;  // Display title, defaults to link name
}

/**
 * An external URL reference
 */
export interface UrlLink {
	title: string;
	url: string;
}

/**
 * An item in a list - plain text or a link
 */
export type ListItem = string | WikiLink | UrlLink;

/**
 * A labeled group of items - renders as bold label followed by bullet list
 */
export interface LabeledGroup {
	label: string;
	items: ListItem[];
}

/**
 * Detailed content - introductory text followed by labeled groups
 * Used when a section has both a summary paragraph and structured sub-sections
 */
export interface DetailedContent {
	summary: string;
	details: LabeledGroup[];
}

/**
 * Flexible field - all KB fields use this
 * Supports four forms:
 * - string: renders as paragraph
 * - ListItem[]: renders as bullet list
 * - LabeledGroup[]: renders as labeled sub-sections (bold label + items)
 * - DetailedContent: paragraph + labeled sub-sections
 */
export type FlexibleField = string | ListItem[] | LabeledGroup[] | DetailedContent;

/**
 * Revision history entry
 */
export interface RevisionEntry {
	version: string;
	date: string;
	author: string;
	reviewed_by?: string;
	description?: string;
}

/**
 * KB Export frontmatter - the main export configuration
 * Lives under `kb_export` key in frontmatter
 */
export interface KBExportFrontmatter {
	doc_type: 'howto' | 'procedure' | 'faq' | 'runbook';
	title: string;

	// All KB fields use FlexibleField
	purpose?: FlexibleField;
	scope?: FlexibleField;
	prerequisites?: FlexibleField;
	dependencies?: FlexibleField;
	related_documents?: FlexibleField;

	// Version history (table format)
	revision_history?: RevisionEntry[];
}

/**
 * Full frontmatter structure with kb_export namespace
 */
export interface DocumentFrontmatter {
	kb_export?: KBExportFrontmatter;
	// Other frontmatter fields (tags, aliases, etc.) are ignored by exporter
	[key: string]: unknown;
}

/**
 * Central registry of KB fields: canonical key, display label, and the
 * heading-text prefixes that identify the field in body content.
 * The section extractor, KB Preview, and DOCX export all derive from this,
 * so adding a field or an alternate heading spelling is a one-place change.
 * Prefixes are matched case-insensitively with startsWith; order matters
 * (first match wins), so keep more specific prefixes before general ones.
 */
export const KB_FIELD_REGISTRY: Array<{ key: string; label: string; prefixes: string[] }> = [
	{ key: 'purpose', label: 'Purpose', prefixes: ['purpose'] },
	{ key: 'scope', label: 'Scope', prefixes: ['scope'] },
	{ key: 'prerequisites', label: 'Prerequisites', prefixes: ['prerequisite'] },
	{ key: 'dependencies', label: 'Dependencies', prefixes: ['dependencies', 'dependency'] },
	{ key: 'related_documents', label: 'Related Documents', prefixes: ['related document', 'related'] },
];

/**
 * Match a heading text against the KB field registry.
 * Returns the canonical field key or null.
 */
export function matchKBFieldByHeading(headingText: string): string | null {
	const normalized = headingText.toLowerCase().trim();
	for (const field of KB_FIELD_REGISTRY) {
		if (field.prefixes.some(prefix => normalized.startsWith(prefix))) {
			return field.key;
		}
	}
	return null;
}

/**
 * Type guards for FlexibleField forms, shared by the DOCX and HTML renderers
 */
export function isDetailedContent(obj: unknown): obj is DetailedContent {
	return typeof obj === 'object' && obj !== null && 'summary' in obj && 'details' in obj;
}

export function isWikiLink(obj: unknown): obj is WikiLink {
	return typeof obj === 'object' && obj !== null && 'link' in obj && !('url' in obj);
}

export function isUrlLink(obj: unknown): obj is UrlLink {
	return typeof obj === 'object' && obj !== null && 'url' in obj && 'title' in obj;
}

export function isLabeledGroup(obj: unknown): obj is LabeledGroup {
	return typeof obj === 'object' && obj !== null && 'label' in obj && 'items' in obj;
}

export function isListItem(value: unknown): value is ListItem {
	return typeof value === 'string' || isWikiLink(value) || isUrlLink(value);
}

/**
 * Field metadata for rendering in DOCX
 */
export interface FrontmatterFieldConfig {
	key: string;
	label: string;
	headingLevel: 2 | 3;
	renderType: 'flexible' | 'table';
}

/**
 * Field configuration for document types
 * Defines order and rendering of frontmatter sections
 * Split into "before body" and "after body" sections
 */
export const DOCUMENT_FIELD_CONFIGS: Record<string, { before: FrontmatterFieldConfig[]; after: FrontmatterFieldConfig[] }> = {
	howto: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'flexible' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'flexible' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
	procedure: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'flexible' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'flexible' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
	faq: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'flexible' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
	runbook: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'flexible' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'flexible' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
};
