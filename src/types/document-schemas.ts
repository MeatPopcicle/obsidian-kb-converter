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
 * Scope field - what the document applies to and excludes
 */
export interface ScopeField {
	applies_to?: string[];
	excludes?: string[];
}

/**
 * External dependency link
 */
export interface DependencyLink {
	title: string;
	url: string;
}

/**
 * Internal document reference
 */
export interface RelatedDocument {
	link: string;
	title?: string;
}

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

	// Purpose - can be string or structured
	purpose?: string | PurposeField;

	// Scope - what this applies to
	scope?: string | ScopeField;

	// Prerequisites list
	prerequisites?: string[];

	// External dependencies (URLs)
	dependencies?: DependencyLink[];

	// Related internal documents (wiki-links)
	related_documents?: RelatedDocument[];

	// Version history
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
	renderType: 'paragraph' | 'bullets' | 'scope' | 'links' | 'table';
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
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'scope' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'bullets' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'links' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'links' },
		]
	},
	procedure: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'scope' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'bullets' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'links' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'links' },
		]
	},
	faq: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'scope' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'links' },
		]
	},
	runbook: {
		before: [
			{ key: 'purpose', label: 'Purpose', headingLevel: 2, renderType: 'paragraph' },
			{ key: 'scope', label: 'Scope', headingLevel: 2, renderType: 'scope' },
			{ key: 'prerequisites', label: 'Prerequisites', headingLevel: 2, renderType: 'bullets' },
			{ key: 'dependencies', label: 'Dependencies', headingLevel: 2, renderType: 'links' },
		],
		after: [
			{ key: 'related_documents', label: 'Related Documents', headingLevel: 2, renderType: 'links' },
		]
	},
};
