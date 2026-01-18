/**
 * Document schema types for frontmatter-based export
 * All KB export fields live under the `kb_export` namespace
 */

/**
 * Purpose field - supports simple string or structured format
 */
export interface PurposeField {
	summary: string;
	context?: string;
}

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
 * A structured section with named sub-sections
 * Keys are arbitrary (user-defined bold headers)
 * Values are arrays of list items
 */
export type StructuredSection = Record<string, ListItem[]>;

/**
 * Flexible field - all list-based fields use this
 * Supports three forms:
 * - string: renders as paragraph
 * - ListItem[]: renders as bullet list
 * - StructuredSection: renders as bold headers with lists
 */
export type FlexibleField = string | ListItem[] | StructuredSection;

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

	// Purpose - can be string or structured (prose-focused)
	purpose?: string | PurposeField;

	// All list-based fields use FlexibleField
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
 * Field metadata for rendering in DOCX
 */
export interface FrontmatterFieldConfig {
	key: string;
	label: string;
	headingLevel: 2 | 3;
	renderType: 'paragraph' | 'flexible' | 'table';
}

/**
 * Field configuration for document types
 * Defines order and rendering of frontmatter sections
 * Split into "before body" and "after body" sections
 */
export const DOCUMENT_FIELD_CONFIGS: Record<string, { before: FrontmatterFieldConfig[]; after: FrontmatterFieldConfig[] }> = {
	howto: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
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
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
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
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
	runbook: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'flexible' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'flexible' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'flexible' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'flexible' },
		]
	},
};
