/**
 * Generate DOCX paragraphs from frontmatter metadata
 * Handles the kb_export namespace structure
 */

import {
	Paragraph,
	TextRun,
	HeadingLevel,
	Table,
	TableRow,
	TableCell,
	WidthType,
	BorderStyle
} from 'docx';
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

// Company template styles (must match docx-generator.ts)
const COMPANY_STYLES = {
	bodyFont: 'Tenorite',
	bodySize: 22,
	heading1Size: 32,
	heading2Size: 28,
	heading3Size: 24,
	headingColor: '4F81BD',
	bodyColor: '000000',
};

/**
 * Result of frontmatter section generation
 * Split into sections that go before and after the body content
 */
export interface FrontmatterSectionsResult {
	before: (Paragraph | Table)[];  // Title, Purpose, Scope, Prerequisites, Dependencies
	after: (Paragraph | Table)[];   // Related Documents, Revision History
}

/**
 * Generate DOCX paragraphs for frontmatter metadata sections
 * Extracts kb_export namespace and renders configured fields
 * Returns sections split into "before body" and "after body"
 */
export function createFrontmatterSections(
	frontmatter: Record<string, unknown>,
	customFieldOrder?: string[]
): FrontmatterSectionsResult {
	const before: (Paragraph | Table)[] = [];
	const after: (Paragraph | Table)[] = [];

	// Extract kb_export namespace
	const kbExport = frontmatter.kb_export as KBExportFrontmatter | undefined;
	if (!kbExport) {
		// No kb_export namespace - check for flat structure (backwards compatibility)
		if (frontmatter.doc_type || frontmatter.title) {
			return createFrontmatterSectionsFlat(frontmatter, customFieldOrder);
		}
		return { before, after };
	}

	const docType = kbExport.doc_type || 'howto';

	// Get field configuration for this document type
	const fieldConfig = DOCUMENT_FIELD_CONFIGS[docType] || DOCUMENT_FIELD_CONFIGS.howto;

	// Generate title if present (goes in "before")
	if (kbExport.title) {
		before.push(createHeadingParagraph(kbExport.title, 1));
	}

	// Generate "before body" sections
	for (const config of fieldConfig.before) {
		const value = kbExport[config.key as keyof KBExportFrontmatter];
		if (value === undefined || value === null) continue;

		before.push(createHeadingParagraph(config.label, config.headingLevel));
		before.push(...renderField(config, value));
	}

	// Generate "after body" sections
	for (const config of fieldConfig.after) {
		const value = kbExport[config.key as keyof KBExportFrontmatter];
		if (value === undefined || value === null) continue;

		after.push(createHeadingParagraph(config.label, config.headingLevel));
		after.push(...renderField(config, value));
	}

	// Render revision history as table at the end (if present)
	if (kbExport.revision_history && kbExport.revision_history.length > 0) {
		after.push(createHeadingParagraph('Revision History', 2));
		after.push(createRevisionHistoryTable(kbExport.revision_history));
	}

	return { before, after };
}

/**
 * Render a field based on its configuration
 */
function renderField(config: FrontmatterFieldConfig, value: unknown): (Paragraph | Table)[] {
	switch (config.renderType) {
		case 'flexible':
			return renderFlexibleField(value as FlexibleField);
		default:
			return [];
	}
}

/**
 * Backwards compatibility - handle flat frontmatter structure
 */
function createFrontmatterSectionsFlat(
	frontmatter: Record<string, unknown>,
	customFieldOrder?: string[]
): FrontmatterSectionsResult {
	const before: (Paragraph | Table)[] = [];
	const after: (Paragraph | Table)[] = [];
	const docType = (frontmatter.doc_type as string) || 'howto';
	const fieldConfig = DOCUMENT_FIELD_CONFIGS[docType] || DOCUMENT_FIELD_CONFIGS.howto;

	// Generate title if present
	if (frontmatter.title) {
		before.push(createHeadingParagraph(frontmatter.title as string, 1));
	}

	// Process "before" fields
	for (const config of fieldConfig.before) {
		const value = frontmatter[config.key];
		if (value === undefined || value === null || value === '') continue;

		before.push(createHeadingParagraph(config.label, config.headingLevel));
		before.push(...renderFlexibleField(value as FlexibleField));
	}

	// Process "after" fields
	for (const config of fieldConfig.after) {
		const value = frontmatter[config.key];
		if (value === undefined || value === null || value === '') continue;

		after.push(createHeadingParagraph(config.label, config.headingLevel));
		after.push(...renderFlexibleField(value as FlexibleField));
	}

	return { before, after };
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
 * Format a ListItem as display text
 */
function formatListItem(item: ListItem): string {
	if (typeof item === 'string') {
		return item;
	}
	if (isUrlLink(item)) {
		return `${item.title}: ${item.url}`;
	}
	// WikiLink
	return item.title || item.link;
}

/**
 * Render a flexible field - handles four forms:
 * - DetailedContent: paragraph + labeled sub-sections
 * - string: renders as paragraph
 * - ListItem[]: renders as bullet list
 * - LabeledGroup[]: renders as labeled sub-sections (bold label + items)
 */
function renderFlexibleField(value: FlexibleField): Paragraph[] {
	const paragraphs: Paragraph[] = [];

	// Form 4: DetailedContent → paragraph + labeled groups (check before array)
	if (isDetailedContent(value)) {
		paragraphs.push(createContentParagraph(value.summary));
		for (const group of value.details) {
			paragraphs.push(createBoldParagraph(group.label + ':'));
			for (const item of group.items) {
				if (isListItem(item)) {
					paragraphs.push(createBulletParagraph(formatListItem(item)));
				}
			}
		}
		return paragraphs;
	}

	// Form 1: Simple string → paragraph
	if (typeof value === 'string') {
		paragraphs.push(createContentParagraph(value));
		return paragraphs;
	}

	// Form 2 & 3: Array - check first element to determine type
	if (Array.isArray(value) && value.length > 0) {
		// Form 3: LabeledGroup[] → labeled sub-sections
		if (isLabeledGroup(value[0])) {
			for (const group of value as LabeledGroup[]) {
				// Add bold label
				paragraphs.push(createBoldParagraph(group.label + ':'));

				// Add items as bullets
				for (const item of group.items) {
					if (isListItem(item)) {
						paragraphs.push(createBulletParagraph(formatListItem(item)));
					}
				}
			}
			return paragraphs;
		}

		// Form 2: ListItem[] → simple bullet list
		for (const item of value) {
			if (isListItem(item)) {
				paragraphs.push(createBulletParagraph(formatListItem(item)));
			}
		}
	}

	return paragraphs;
}

/**
 * Create revision history table
 */
function createRevisionHistoryTable(history: RevisionEntry[]): Table {
	const headerRow = new TableRow({
		children: [
			createTableCell('Version', true),
			createTableCell('Date', true),
			createTableCell('Author', true),
			createTableCell('Description', true),
		],
		tableHeader: true
	});

	const dataRows = history.map(entry => new TableRow({
		children: [
			createTableCell(entry.version),
			createTableCell(entry.date),
			createTableCell(entry.author),
			createTableCell(entry.description || ''),
		]
	}));

	return new Table({
		rows: [headerRow, ...dataRows],
		width: { size: 100, type: WidthType.PERCENTAGE }
	});
}

function createTableCell(text: string, isHeader = false): TableCell {
	return new TableCell({
		children: [
			new Paragraph({
				children: [
					new TextRun({
						text,
						font: COMPANY_STYLES.bodyFont,
						size: COMPANY_STYLES.bodySize,
						bold: isHeader,
						color: isHeader ? 'FFFFFF' : COMPANY_STYLES.bodyColor
					})
				]
			})
		],
		shading: isHeader ? { fill: '404040' } : undefined,
		borders: {
			top: { style: BorderStyle.SINGLE, size: 1, color: '000000' },
			bottom: { style: BorderStyle.SINGLE, size: 1, color: '000000' },
			left: { style: BorderStyle.SINGLE, size: 1, color: '000000' },
			right: { style: BorderStyle.SINGLE, size: 1, color: '000000' },
		}
	});
}

function createHeadingParagraph(text: string, level: number): Paragraph {
	const headingLevels: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
		1: HeadingLevel.HEADING_1,
		2: HeadingLevel.HEADING_2,
		3: HeadingLevel.HEADING_3,
	};

	const sizes: Record<number, number> = {
		1: COMPANY_STYLES.heading1Size,
		2: COMPANY_STYLES.heading2Size,
		3: COMPANY_STYLES.heading3Size,
	};

	return new Paragraph({
		heading: headingLevels[level] || HeadingLevel.HEADING_2,
		children: [
			new TextRun({
				text,
				font: COMPANY_STYLES.bodyFont,
				size: sizes[level] || COMPANY_STYLES.heading2Size,
				bold: true,
				color: COMPANY_STYLES.headingColor
			})
		],
		spacing: {
			before: level === 1 ? 0 : 240,
			after: 120
		}
	});
}

function createContentParagraph(text: string): Paragraph {
	return new Paragraph({
		children: [
			new TextRun({
				text,
				font: COMPANY_STYLES.bodyFont,
				size: COMPANY_STYLES.bodySize,
				color: COMPANY_STYLES.bodyColor
			})
		],
		spacing: { after: 120 }
	});
}

function createBoldParagraph(text: string): Paragraph {
	return new Paragraph({
		children: [
			new TextRun({
				text,
				font: COMPANY_STYLES.bodyFont,
				size: COMPANY_STYLES.bodySize,
				bold: true,
				color: COMPANY_STYLES.bodyColor
			})
		],
		spacing: { before: 120, after: 60 }
	});
}

function createBulletParagraph(text: string): Paragraph {
	return new Paragraph({
		children: [
			new TextRun({
				text: '• ',
				font: COMPANY_STYLES.bodyFont,
				size: COMPANY_STYLES.bodySize
			}),
			new TextRun({
				text,
				font: COMPANY_STYLES.bodyFont,
				size: COMPANY_STYLES.bodySize,
				color: COMPANY_STYLES.bodyColor
			})
		],
		indent: { left: 720, hanging: 360 },
		spacing: { after: 60 }
	});
}
