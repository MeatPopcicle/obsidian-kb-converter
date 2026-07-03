import { Plugin } from 'unified';
import { Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';

export interface WikiLinkOptions {
	mode: 'remove' | 'text';  // remove entirely or convert to plain text
}

/**
 * Remark plugin to handle Obsidian wiki-links
 *
 * Handles:
 * - [[page]] - simple wiki-link
 * - [[page|display text]] - wiki-link with alias
 * - ![[image.png]] - embedded images (handled separately)
 */
export const wikiLinkPlugin: Plugin<[WikiLinkOptions?], Root> = (options = { mode: 'remove' }) => {
	return (tree: Root) => {
		visit(tree, 'text', (node: Text, index, parent) => {
			if (!parent || index === undefined) return;

			const text = node.value;

			// Pattern for wiki-links (not image embeds)
			// Matches [[page]] or [[page|alias]]
			const wikiLinkPattern = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

			let match;
			let lastIndex = 0;
			const newNodes: Text[] = [];
			let hasChanges = false;

			while ((match = wikiLinkPattern.exec(text)) !== null) {
				hasChanges = true;

				// Add text before the match
				if (match.index > lastIndex) {
					newNodes.push({
						type: 'text',
						value: text.substring(lastIndex, match.index)
					});
				}

				// Handle the wiki-link based on mode
				if (options.mode === 'text') {
					// Convert to plain text (use alias if present, otherwise page name)
					const displayText = match[2] || match[1];
					newNodes.push({
						type: 'text',
						value: displayText
					});
				}
				// If mode is 'remove', we don't add anything

				lastIndex = match.index + match[0].length;
			}

			// Add remaining text after last match
			if (hasChanges) {
				if (lastIndex < text.length) {
					newNodes.push({
						type: 'text',
						value: text.substring(lastIndex)
					});
				}

				// Replace the node with new nodes
				if (newNodes.length === 0) {
					// Remove the node entirely if nothing left
					(parent.children as any[]).splice(index, 1);
				} else if (newNodes.length === 1) {
					node.value = newNodes[0].value;
				} else {
					// Replace with multiple nodes
					(parent.children as any[]).splice(index, 1, ...newNodes);
				}
			}
		});
	};
};

/**
 * Convert Obsidian image embeds to standard markdown images so they survive
 * parsing and reach the DOCX generator as image nodes.
 *
 * ![[image.png]] becomes ![](<image.png>) and ![[image.png|400]] becomes
 * ![400](<image.png>). The optional width lands in the alt text, where the
 * generator picks it up. Angle brackets keep filenames with spaces parseable.
 *
 * Must run BEFORE the wiki-link plugin, which would otherwise strip the
 * [[...]] portion and leave a stray "!".
 */
export function convertImageEmbedsToMarkdown(content: string): string {
	const imageEmbedPattern = /!\[\[([^\]|]+\.(?:png|jpe?g|gif|svg|webp|bmp|ico))(?:\|(\d+))?\]\]/gi;
	return content.replace(imageEmbedPattern, (_match, filename: string, width?: string) => {
		return `![${width || ''}](<${filename.trim()}>)`;
	});
}
