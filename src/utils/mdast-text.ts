import { Content } from 'mdast';

/**
 * Extract plain text content from mdast nodes recursively.
 * Preserves inline code values and link text; shared by the section extractor,
 * DOCX generator, and style helpers.
 */
export function extractTextFromNodes(nodes: Content[]): string {
	let text = '';
	for (const node of nodes) {
		if (node.type === 'text' || node.type === 'inlineCode') {
			text += node.value;
		} else if ('children' in node && Array.isArray(node.children)) {
			text += extractTextFromNodes(node.children as Content[]);
		}
	}
	return text;
}
