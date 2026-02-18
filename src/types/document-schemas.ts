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
