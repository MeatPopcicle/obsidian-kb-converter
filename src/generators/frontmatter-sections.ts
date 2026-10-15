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
	FlexibleField,
	ListItem,
	LabeledGroup,
	RevisionEntry,
	FrontmatterFieldConfig,
	DOCUMENT_FIELD_CONFIGS,
	isDetailedContent,
	isUrlLink,
	isLabeledGroup,
	isListItem
} from '../types/document-schemas';
import { COMPANY_STYLES } from './company-styles';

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
	frontmatter: Record<string, unknown>
): FrontmatterSectionsResult {
	const before: (Paragraph | Table)[] = [];
	const after: (Paragraph | Table)[] = [];

	// Extract kb_export namespace
	const kbExport = frontmatter.kb_export as KBExportFrontmatter | undefined;
	if (!kbExport) {
		// No kb_export namespace - check for flat structure (backwards compatibility)
		if (frontmatter.doc_type || frontmatter.title) {
			return createFrontmatterSectionsFlat(frontmatter);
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
	frontmatter: Record<string, unknown>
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

	// YAML can hand us numbers/booleans (e.g. version: 1.0) - treat as text
	if (typeof value === 'number' || typeof value === 'boolean') {
		value = String(value);
	}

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
	// Only show the Reviewed By column when at least one entry uses it
	const hasReviewedBy = history.some(entry => entry.reviewed_by);

	const headerLabels = hasReviewedBy
		? ['Version', 'Date', 'Author', 'Reviewed By', 'Description']
		: ['Version', 'Date', 'Author', 'Description'];

	const headerRow = new TableRow({
		children: headerLabels.map(label => createTableCell(label, true)),
		tableHeader: true
	});

	const dataRows = history.map(entry => {
		const values = hasReviewedBy
			? [entry.version, entry.date, entry.author, entry.reviewed_by || '', entry.description || '']
			: [entry.version, entry.date, entry.author, entry.description || ''];
		return new TableRow({
			children: values.map(value => createTableCell(value))
		});
	});

	return new Table({
		rows: [headerRow, ...dataRows],
		width: { size: 100, type: WidthType.PERCENTAGE }
	});
}

function createTableCell(text: unknown, isHeader = false): TableCell {
	return new TableCell({
		children: [
			new Paragraph({
				children: [
					new TextRun({
						text: text === undefined || text === null ? '' : String(text),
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
