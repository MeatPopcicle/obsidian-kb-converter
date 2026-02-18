/**
 * Section Extractor - extracts KB sections from markdown body
 *
 * Scans markdown AST for H2 headings matching KB field names and extracts
 * their content for merging with frontmatter.
 */

import { Root, Content, Heading, Paragraph, List, ListItem as MdListItem, Text, Strong, Link, InlineCode } from 'mdast';
import { FlexibleField, ListItem, LabeledGroup, UrlLink } from '../types/document-schemas';

/**
 * KB field names that can be extracted from body (case-insensitive matching)
 * Uses startsWith matching for flexibility (e.g., "Prerequisites & Required Approvals")
 */
const KB_SECTION_PREFIXES: Array<{ prefix: string; field: string }> = [
	{ prefix: 'purpose', field: 'purpose' },
	{ prefix: 'scope', field: 'scope' },
	{ prefix: 'prerequisite', field: 'prerequisites' },  // matches "Prerequisites", "Prerequisites & ..."
	{ prefix: 'dependencies', field: 'dependencies' },
	{ prefix: 'dependency', field: 'dependencies' },
	{ prefix: 'related document', field: 'related_documents' },
	{ prefix: 'related', field: 'related_documents' },
];

/**
 * Result of section extraction
 */
export interface ExtractedSections {
	/** Extracted field values (converted to FlexibleField) */
	purpose?: FlexibleField;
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
 * Handles text, inline code, and traverses children
 */
function extractTextFromNodes(nodes: Content[]): string {
	let text = '';
	for (const node of nodes) {
		if (node.type === 'text') {
			text += (node as Text).value;
		} else if (node.type === 'inlineCode') {
			// Preserve inline code content
			text += (node as InlineCode).value;
		} else if (node.type === 'link') {
			// For links, extract the link text
			text += extractTextFromNodes((node as Link).children as Content[]);
		} else if ('children' in node && Array.isArray(node.children)) {
			text += extractTextFromNodes(node.children as Content[]);
		}
	}
	return text;
}

/**
 * Check if a heading matches a KB section name (using prefix matching)
 * Returns the normalized field name or null
 */
function matchKBSection(heading: Heading): string | null {
	if (heading.depth !== 2) return null;

	const text = extractTextFromNodes(heading.children as Content[]).toLowerCase().trim();

	// Try prefix matching
	for (const { prefix, field } of KB_SECTION_PREFIXES) {
		if (text.startsWith(prefix)) {
			return field;
		}
	}

	return null;
}

/**
 * Convert paragraph nodes to a string
 * For simple sections without lists
 */
function paragraphsToString(nodes: Content[]): string {
	const parts: string[] = [];
	for (const node of nodes) {
		if (node.type === 'paragraph') {
			const text = extractTextFromNodes((node as Paragraph).children as Content[]).trim();
			if (text) {
				parts.push(text);
			}
		}
	}
	return parts.join(' ').trim();
}

/**
 * Extract just the first paragraph as a simple string
 * Used for Purpose field summary
 */
function firstParagraphToString(nodes: Content[]): string {
	for (const node of nodes) {
		if (node.type === 'paragraph') {
			// Skip paragraphs that are just bold labels
			const para = node as Paragraph;
			if (para.children.length === 1 && para.children[0].type === 'strong') {
				continue; // Skip label-only paragraphs
			}
			return extractTextFromNodes(para.children as Content[]).trim();
		}
	}
	return '';
}

/**
 * Extract a ListItem from paragraph children
 * Detects links and creates UrlLink objects, otherwise returns string
 */
function extractListItemFromParagraph(paragraph: Paragraph): ListItem | null {
	const children = paragraph.children as Content[];

	// Check if the paragraph is primarily a link
	if (children.length >= 1) {
		const firstChild = children[0];

		// If first child is a link, extract as UrlLink
		if (firstChild.type === 'link') {
			const link = firstChild as Link;
			const title = extractTextFromNodes(link.children as Content[]).trim();
			const url = link.url;

			if (title && url) {
				return { title, url } as UrlLink;
			}
		}
	}

	// Otherwise extract as plain text
	const text = extractTextFromNodes(children);
	if (text.trim()) {
		return text.trim();
	}

	return null;
}

/**
 * Convert a list node to ListItem[]
 * Detects links and preserves them as UrlLink objects
 */
function listToItems(list: List): ListItem[] {
	const items: ListItem[] = [];

	for (const item of list.children) {
		// Extract from the list item's paragraph children
		for (const child of (item as MdListItem).children) {
			if (child.type === 'paragraph') {
				const listItem = extractListItemFromParagraph(child as Paragraph);
				if (listItem) {
					items.push(listItem);
				}
			}
		}
	}

	return items;
}

/**
 * Collect all list items from all lists in the content
 */
function collectAllListItems(nodes: Content[]): ListItem[] {
	const items: ListItem[] = [];
	for (const node of nodes) {
		if (node.type === 'list') {
			items.push(...listToItems(node as List));
		}
	}
	return items;
}

/**
 * Check if a paragraph starts with bold text (potential label)
 * Returns the bold text if found, null otherwise
 */
function extractBoldLabel(paragraph: Paragraph): string | null {
	if (paragraph.children.length === 0) return null;

	const firstChild = paragraph.children[0];
	if (firstChild.type === 'strong') {
		const labelText = extractTextFromNodes((firstChild as Strong).children as Content[]);
		// Clean up trailing colon if present
		return labelText.replace(/:$/, '').trim();
	}
	return null;
}

/**
 * Check if content has labeled groups pattern (bold label followed by list)
 * Pattern: Paragraph with bold text, then List, repeating
 */
function hasLabeledGroupPattern(nodes: Content[]): boolean {
	let foundLabelThenList = false;

	for (let i = 0; i < nodes.length - 1; i++) {
		const current = nodes[i];
		const next = nodes[i + 1];

		if (current.type === 'paragraph' && next.type === 'list') {
			const label = extractBoldLabel(current as Paragraph);
			if (label) {
				foundLabelThenList = true;
			}
		}
	}

	return foundLabelThenList;
}

/**
 * Extract labeled groups from content
 * Finds pattern: bold paragraph followed by list
 */
function extractLabeledGroups(nodes: Content[]): LabeledGroup[] {
	const groups: LabeledGroup[] = [];
	let i = 0;

	while (i < nodes.length) {
		const current = nodes[i];

		if (current.type === 'paragraph') {
			const label = extractBoldLabel(current as Paragraph);

			if (label && i + 1 < nodes.length && nodes[i + 1].type === 'list') {
				// Found label + list pattern
				const listNode = nodes[i + 1] as List;
				groups.push({
					label: label,
					items: listToItems(listNode)
				});
				i += 2; // Skip both paragraph and list
				continue;
			}
		}

		i++;
	}

	return groups;
}

/**
 * Convert section content to FlexibleField
 * Detects and handles:
 * - Labeled groups with intro text -> DetailedContent (summary + details)
 * - Labeled groups only (bold label + list) -> LabeledGroup[]
 * - Simple lists -> ListItem[]
 * - Paragraphs only -> string
 */
function contentToFlexibleField(nodes: Content[]): FlexibleField {
	// Check for labeled group pattern first (bold label followed by list)
	if (hasLabeledGroupPattern(nodes)) {
		const groups = extractLabeledGroups(nodes);
		if (groups.length > 0) {
			const summary = firstParagraphToString(nodes);
			if (summary) {
				return { summary, details: groups };  // DetailedContent
			}
			return groups;  // LabeledGroup[] only
		}
	}

	// Check if there's a list in the content
	const hasLists = nodes.some(n => n.type === 'list');

	if (hasLists) {
		// Collect items from ALL lists in the section
		return collectAllListItems(nodes);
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
					result.purpose = value;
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

		// Try prefix matching
		for (const { prefix, field } of KB_SECTION_PREFIXES) {
			if (normalized.startsWith(prefix)) {
				found.add(field);
				break;
			}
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
