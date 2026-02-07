/**
 * Section Extractor - extracts KB sections from markdown body
 *
 * Scans markdown AST for H2 headings matching KB field names and extracts
 * their content for merging with frontmatter.
 */

import { Root, Content, Heading, Paragraph, List, ListItem as MdListItem, Text } from 'mdast';
import { FlexibleField, ListItem, PurposeField } from '../types/document-schemas';

/**
 * KB field names that can be extracted from body (case-insensitive matching)
 */
const KB_SECTION_NAMES: Record<string, string> = {
	'purpose': 'purpose',
	'scope': 'scope',
	'prerequisites': 'prerequisites',
	'prerequisite': 'prerequisites',
	'dependencies': 'dependencies',
	'dependency': 'dependencies',
	'related documents': 'related_documents',
	'related document': 'related_documents',
	'related': 'related_documents',
};

/**
 * Result of section extraction
 */
export interface ExtractedSections {
	/** Extracted field values (converted to FlexibleField) */
	purpose?: string | PurposeField;
	scope?: FlexibleField;
	prerequisites?: FlexibleField;
	dependencies?: FlexibleField;
	related_documents?: FlexibleField;

	/** Track which sections were found in body (using normalized field names) */
	foundInBody: Set<string>;

	/** Body content with KB sections removed */
	remainingBody: Content[];
}

/**
 * Extract text content from AST nodes recursively
 */
function extractTextFromNodes(nodes: Content[]): string {
	let text = '';
	for (const node of nodes) {
		if (node.type === 'text') {
			text += (node as Text).value;
		} else if ('children' in node && Array.isArray(node.children)) {
			text += extractTextFromNodes(node.children as Content[]);
		}
	}
	return text;
}

/**
 * Check if a heading matches a KB section name
 * Returns the normalized field name or null
 */
function matchKBSection(heading: Heading): string | null {
	if (heading.depth !== 2) return null;

	const text = extractTextFromNodes(heading.children as Content[]).toLowerCase().trim();
	return KB_SECTION_NAMES[text] || null;
}

/**
 * Convert paragraph nodes to a string
 */
function paragraphsToString(nodes: Content[]): string {
	const parts: string[] = [];
	for (const node of nodes) {
		if (node.type === 'paragraph') {
			parts.push(extractTextFromNodes((node as Paragraph).children as Content[]));
		}
	}
	return parts.join('\n\n');
}

/**
 * Convert a list node to ListItem[]
 */
function listToItems(list: List): ListItem[] {
	const items: ListItem[] = [];

	for (const item of list.children) {
		// Extract text from the list item's paragraph children
		for (const child of (item as MdListItem).children) {
			if (child.type === 'paragraph') {
				const text = extractTextFromNodes((child as Paragraph).children as Content[]);
				if (text.trim()) {
					items.push(text.trim());
				}
			}
		}
	}

	return items;
}

/**
 * Convert section content to FlexibleField
 * - If only paragraphs: returns string
 * - If contains list: returns ListItem[]
 */
function contentToFlexibleField(nodes: Content[]): FlexibleField {
	// Check if there's a list in the content
	const listNode = nodes.find(n => n.type === 'list') as List | undefined;

	if (listNode) {
		return listToItems(listNode);
	}

	// No list - return as string
	return paragraphsToString(nodes);
}

/**
 * Extract KB sections from markdown AST
 *
 * Finds H2 headings matching KB field names, extracts their content,
 * and returns both the extracted values and the remaining body.
 */
export function extractKBSections(ast: Root): ExtractedSections {
	const result: ExtractedSections = {
		foundInBody: new Set(),
		remainingBody: [],
	};

	let currentSection: string | null = null;
	let currentContent: Content[] = [];
	let skipUntilNextH2 = false;

	const flushSection = () => {
		if (currentSection && currentContent.length > 0) {
			const value = contentToFlexibleField(currentContent);

			switch (currentSection) {
				case 'purpose':
					// Purpose is typically a string or PurposeField
					result.purpose = typeof value === 'string' ? value : paragraphsToString(currentContent);
					break;
				case 'scope':
					result.scope = value;
					break;
				case 'prerequisites':
					result.prerequisites = value;
					break;
				case 'dependencies':
					result.dependencies = value;
					break;
				case 'related_documents':
					result.related_documents = value;
					break;
			}
		}
		currentSection = null;
		currentContent = [];
	};

	for (const node of ast.children) {
		if (node.type === 'heading') {
			const heading = node as Heading;

			if (heading.depth === 2) {
				// Flush previous section
				flushSection();

				// Check if this heading matches a KB section
				const match = matchKBSection(heading);
				if (match) {
					currentSection = match;
					result.foundInBody.add(match);
					skipUntilNextH2 = true;
					continue; // Don't add heading to remaining body
				} else {
					// Not a KB section - add to remaining body
					skipUntilNextH2 = false;
					result.remainingBody.push(node);
				}
			} else {
				// Non-H2 heading
				if (skipUntilNextH2) {
					// Part of current KB section content
					currentContent.push(node);
				} else {
					result.remainingBody.push(node);
				}
			}
		} else {
			// Non-heading node
			if (skipUntilNextH2) {
				// Part of current KB section content
				currentContent.push(node);
			} else {
				result.remainingBody.push(node);
			}
		}
	}

	// Flush final section
	flushSection();

	return result;
}

/**
 * Get the set of KB section heading names that exist in body content
 * Used by preview to determine which frontmatter sections to skip
 *
 * This is a simpler version that just scans for heading text matches
 * without full extraction - useful for DOM-based detection in preview
 */
export function findKBSectionHeadings(headingTexts: string[]): Set<string> {
	const found = new Set<string>();

	for (const text of headingTexts) {
		const normalized = text.toLowerCase().trim();
		const match = KB_SECTION_NAMES[normalized];
		if (match) {
			found.add(match);
		}
	}

	return found;
}

/**
 * Mapping from normalized field names to display labels
 * Used for comparison with DOM heading text
 */
export const KB_FIELD_LABELS: Record<string, string> = {
	'purpose': 'Purpose',
	'scope': 'Scope',
	'prerequisites': 'Prerequisites',
	'dependencies': 'Dependencies',
	'related_documents': 'Related Documents',
};
