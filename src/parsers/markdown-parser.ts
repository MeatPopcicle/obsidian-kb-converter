import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';
import { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { parse as parseYaml } from 'yaml';
import { calloutPlugin } from './callout-plugin';
import { wikiLinkPlugin } from '../utils/wiki-link-remover';

export interface ParseOptions {
	removeWikiLinks?: boolean;
	convertWikiLinksToText?: boolean;
}

export interface ParseResult {
	ast: Root;
	frontmatter: Record<string, unknown> | null;
}

/**
 * Parse markdown content into an AST using remark
 * Extracts YAML frontmatter and returns it separately
 */
export function parseMarkdown(content: string, options: ParseOptions = {}): ParseResult {
	let processor = unified()
		.use(remarkParse)
		.use(remarkFrontmatter, ['yaml'])  // Parse YAML frontmatter
		.use(remarkGfm)  // Tables, strikethrough, tasklists, autolinks
		.use(calloutPlugin);  // Obsidian callouts

	// Handle wiki-links based on options
	if (options.removeWikiLinks) {
		processor = processor.use(wikiLinkPlugin, { mode: 'remove' });
	} else if (options.convertWikiLinksToText) {
		processor = processor.use(wikiLinkPlugin, { mode: 'text' });
	}

	const tree = processor.parse(content);

	// Run transformers
	const result = processor.runSync(tree) as Root;

	// Extract frontmatter from AST
	let frontmatter: Record<string, unknown> | null = null;
	visit(result, 'yaml', (node: { value: string }) => {
		try {
			frontmatter = parseYaml(node.value);
		} catch (e) {
			console.error('Failed to parse frontmatter:', e);
		}
	});

	// Remove yaml node from AST so it doesn't render in body
	result.children = result.children.filter(node => node.type !== 'yaml');

	return { ast: result, frontmatter };
}
