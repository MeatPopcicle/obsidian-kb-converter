import {
	Paragraph,
	TextRun,
	ExternalHyperlink,
	BorderStyle,
	ShadingType
} from 'docx';
import { Content, List, ListItem, Code } from 'mdast';
import { Callout } from '../parsers/callout-plugin';
import { CalloutStyle } from '../settings';
import { COMPANY_STYLES } from './company-styles';
import { extractTextFromNodes } from '../utils/mdast-text';

const DEFAULT_CALLOUT_STYLE: CalloutStyle = {
	background: 'E8F4FD',
	border: '4A90E2',
	leftBorderWidth: 12
};

type CalloutInlineChild = TextRun | ExternalHyperlink;

/**
 * Create styled paragraphs for a callout box
 * Renders paragraphs, lists, and code blocks inside the callout;
 * anything else falls back to its plain text content.
 */
export function createCalloutParagraphs(
	callout: Callout,
	styles: { [type: string]: CalloutStyle }
): Paragraph[] {
	const style = styles[callout.calloutType] || DEFAULT_CALLOUT_STYLE;
	const paragraphs: Paragraph[] = [];

	// Create header paragraph with callout type and title
	const headerText = callout.title
		? `${capitalize(callout.calloutType)}: ${callout.title}`
		: `${capitalize(callout.calloutType)}:`;

	paragraphs.push(createCalloutParagraph(
		[new TextRun({ text: headerText, bold: true })],
		style
	));

	for (const child of callout.children) {
		paragraphs.push(...renderCalloutBlock(child, style));
	}

	return paragraphs;
}

/**
 * Render one block-level node inside a callout as shaded paragraphs
 */
function renderCalloutBlock(node: Content, style: CalloutStyle, listDepth: number = 0): Paragraph[] {
	switch (node.type) {
		case 'paragraph':
			return [createCalloutParagraph(processCalloutInlineContent(node.children), style)];

		case 'list':
			return renderCalloutList(node as List, style, listDepth);

		case 'code':
			return [renderCalloutCode(node as Code, style)];

		default: {
			// Fallback: keep the plain text so content is never silently dropped
			const text = 'children' in node && Array.isArray(node.children)
				? extractTextFromNodes(node.children as Content[])
				: ('value' in node && typeof node.value === 'string' ? node.value : '');
			if (!text.trim()) return [];
			return [createCalloutParagraph([new TextRun({ text })], style)];
		}
	}
}

function renderCalloutList(list: List, style: CalloutStyle, depth: number): Paragraph[] {
	const paragraphs: Paragraph[] = [];
	const isOrdered = list.ordered || false;
	const start = list.start ?? 1;

	for (let i = 0; i < list.children.length; i++) {
		const item = list.children[i] as ListItem;
		for (const child of item.children) {
			if (child.type === 'paragraph') {
				const marker = isOrdered ? `${start + i}. ` : '• ';
				const indent = '    '.repeat(depth);
				paragraphs.push(createCalloutParagraph(
					[new TextRun({ text: `${indent}${marker}` }), ...processCalloutInlineContent(child.children)],
					style
				));
			} else if (child.type === 'list') {
				paragraphs.push(...renderCalloutList(child as List, style, depth + 1));
			}
		}
	}

	return paragraphs;
}

function renderCalloutCode(code: Code, style: CalloutStyle): Paragraph {
	const lines = code.value.split('\n');
	const runs: TextRun[] = [];
	for (let i = 0; i < lines.length; i++) {
		if (i > 0) {
			runs.push(new TextRun({ break: 1 }));
		}
		runs.push(new TextRun({
			text: lines[i],
			font: COMPANY_STYLES.codeFont,
			size: 18  // 9pt
		}));
	}
	return createCalloutParagraph(runs, style);
}

function createCalloutParagraph(
	children: CalloutInlineChild[],
	style: CalloutStyle
): Paragraph {
	// Convert half-points to eighths of a point (docx library units)
	// leftBorderWidth is in half-points in our config, docx border size is eighths of a point
	const leftBorderSize = style.leftBorderWidth * 4;  // 12 half-pt = 48 eighths
	const otherBorderSize = 16;  // 4 half-pt = 0.5pt = 16 eighths

	return new Paragraph({
		children,
		shading: {
			type: ShadingType.SOLID,
			color: style.background
		},
		border: {
			left: {
				style: BorderStyle.SINGLE,
				size: leftBorderSize,
				color: style.border
			},
			top: {
				style: BorderStyle.SINGLE,
				size: otherBorderSize,
				color: style.border
			},
			right: {
				style: BorderStyle.SINGLE,
				size: otherBorderSize,
				color: style.border
			},
			bottom: {
				style: BorderStyle.SINGLE,
				size: otherBorderSize,
				color: style.border
			}
		},
		spacing: {
			before: 120,  // 6pt
			after: 120    // 6pt
		},
		indent: {
			left: 240,   // 12pt in twips
			right: 240
		}
	});
}

function capitalize(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Process inline content for callouts, handling nested formatting, links, and line breaks
 */
function processCalloutInlineContent(
	nodes: any[],
	formatting: { bold?: boolean; italics?: boolean; strike?: boolean } = {}
): CalloutInlineChild[] {
	const runs: CalloutInlineChild[] = [];

	for (const node of nodes) {
		switch (node.type) {
			case 'text':
				runs.push(new TextRun({
					text: node.value,
					bold: formatting.bold,
					italics: formatting.italics,
					strike: formatting.strike
				}));
				break;

			case 'strong':
				runs.push(...processCalloutInlineContent(node.children, {
					...formatting,
					bold: true
				}));
				break;

			case 'emphasis':
				runs.push(...processCalloutInlineContent(node.children, {
					...formatting,
					italics: true
				}));
				break;

			case 'delete':
				runs.push(...processCalloutInlineContent(node.children, {
					...formatting,
					strike: true
				}));
				break;

			case 'inlineCode':
				runs.push(new TextRun({
					text: node.value,
					font: COMPANY_STYLES.codeFont,
					size: 18,  // 9pt
					bold: formatting.bold,
					italics: formatting.italics
				}));
				break;

			case 'break':
				runs.push(new TextRun({ break: 1 }));
				break;

			case 'link': {
				const linkText = extractTextFromNodes(node.children) || node.url;
				if (node.url && /^[a-z][a-z0-9+.-]*:/i.test(node.url)) {
					runs.push(new ExternalHyperlink({
						link: node.url,
						children: [new TextRun({
							text: linkText,
							bold: formatting.bold,
							italics: formatting.italics,
							color: COMPANY_STYLES.linkColor,
							underline: {}
						})]
					}));
				} else {
					runs.push(...processCalloutInlineContent(node.children, formatting));
				}
				break;
			}

			default:
				if (node.value) {
					runs.push(new TextRun({
						text: node.value,
						bold: formatting.bold,
						italics: formatting.italics
					}));
				}
				break;
		}
	}

	return runs;
}
