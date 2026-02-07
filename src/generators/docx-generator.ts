import {
	Document,
	Packer,
	Paragraph,
	TextRun,
	HeadingLevel,
	Table,
	TableRow,
	TableCell,
	WidthType,
	AlignmentType,
	BorderStyle,
	ShadingType,
	ImageRun,
	convertInchesToTwip,
	IImageOptions,
	IStylesOptions,
	TableOfContents
} from 'docx';

// Company template styles (from company-reference.docx)
const COMPANY_STYLES = {
	// Fonts
	bodyFont: 'Tenorite',
	codeFont: 'Consolas',

	// Sizes (in half-points, so 22 = 11pt)
	bodySize: 22,
	heading1Size: 32,  // 16pt
	heading2Size: 28,  // 14pt
	heading3Size: 24,  // 12pt
	heading4Size: 24,  // 12pt
	heading5Size: 24,  // 12pt
	heading6Size: 24,  // 12pt

	// Colors
	headingColor: '4F81BD',  // Blue accent
	bodyColor: '000000',     // Black
	linkColor: '4F81BD',     // Blue accent
};
import { Root, Content, Paragraph as MdParagraph, Heading, Text, Strong, Emphasis, InlineCode, Code, List, ListItem, Table as MdTable, TableRow as MdTableRow, TableCell as MdTableCell, Image, Link } from 'mdast';
import { Callout } from '../parsers/callout-plugin';
import { KBConverterSettings } from '../settings';
import { createCalloutParagraphs } from './callout-styles';
import { createStyledTable } from './table-styles';
import { createCodeBlock } from './code-styles';
import { createFrontmatterSections } from './frontmatter-sections';
import { extractKBSections } from '../utils/section-extractor';
import { KBExportFrontmatter } from '../types/document-schemas';

export interface ImageResolver {
	resolve(filename: string): Promise<{ buffer: ArrayBuffer; width?: number; height?: number } | null>;
}

export interface GenerateOptions {
	frontmatter?: Record<string, unknown>;
	stripBodyHeader?: boolean;
	customFieldOrder?: string[];
	generateTableOfContents?: boolean;
}

export class DocxGenerator {
	private children: (Paragraph | Table)[] = [];
	private settings: KBConverterSettings;
	private imageResolver: ImageResolver | null;
	private numbering: any[] = [];
	private currentListId = 0;
	private skipNextList = false;  // Flag to skip TOC list
	private headingLevelOffset = 0;  // Offset to apply to body headings (for frontmatter mode)

	constructor(settings: KBConverterSettings, imageResolver: ImageResolver | null = null) {
		this.settings = settings;
		this.imageResolver = imageResolver;
	}

	async generate(ast: Root, options: GenerateOptions = {}): Promise<ArrayBuffer> {
		this.children = [];
		this.skipNextList = false;
		this.headingLevelOffset = 0;

		// Store "after body" sections for later
		let afterBodySections: (Paragraph | Table)[] = [];

		// Extract KB sections from body (Purpose, Scope, etc.)
		// These will be merged with frontmatter (body wins conflicts)
		const extracted = extractKBSections(ast);

		// 1. Generate frontmatter "before body" sections (if provided)
		if (options.frontmatter) {
			// Merge extracted body sections with frontmatter (body takes precedence)
			const mergedFrontmatter = this.mergeFrontmatterWithExtracted(
				options.frontmatter,
				extracted
			);

			const { before, after } = createFrontmatterSections(
				mergedFrontmatter,
				options.customFieldOrder
			);

			// Insert title first (first element of before array)
			if (before.length > 0) {
				this.children.push(before[0]); // Title

				// 1b. Insert Table of Contents after title (if enabled)
				if (options.generateTableOfContents) {
					this.children.push(new TableOfContents("Table of Contents", {
						hyperlink: true,
						headingStyleRange: "1-3"
					}));
				}

				// Add remaining "before" sections (Purpose, Scope, etc.)
				this.children.push(...before.slice(1));
			}

			afterBodySections = after;
		} else if (options.generateTableOfContents) {
			// No frontmatter but TOC requested - add TOC at start
			this.children.push(new TableOfContents("Table of Contents", {
				hyperlink: true,
				headingStyleRange: "1-3"
			}));
		}

		// 2. Use remaining body (KB sections already stripped by extractor)
		// Strip first H1 heading from body (title comes from frontmatter)
		let nodesToProcess: Content[] = extracted.remainingBody;
		if (options.stripBodyHeader && options.frontmatter) {
			nodesToProcess = this.stripFirstH1(nodesToProcess);

			// 3. Insert "Step-by-Step" heading before body content
			this.children.push(new Paragraph({
				heading: HeadingLevel.HEADING_2,
				children: [
					new TextRun({
						text: 'Step-by-Step',
						font: COMPANY_STYLES.bodyFont,
						size: COMPANY_STYLES.heading2Size,
						bold: true,
						color: COMPANY_STYLES.headingColor
					})
				],
				spacing: { before: 240, after: 120 }
			}));

			// 3a. Increment body heading levels (H2→H3, H3→H4, etc.)
			this.headingLevelOffset = 1;
		}

		// Note: stripRelatedDocumentsSection is no longer needed here
		// as extractKBSections already removes KB sections including Related Documents

		// 4. Process body content
		for (const node of nodesToProcess) {
			await this.processNode(node);
		}

		// 5. Add "after body" sections (Related Documents, Revision History)
		if (afterBodySections.length > 0) {
			this.children.push(...afterBodySections);
		}

		const doc = new Document({
			styles: {
				default: {
					document: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.bodySize,
							color: COMPANY_STYLES.bodyColor
						}
					},
					heading1: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading1Size,
							bold: true,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 480, after: 120 }
						}
					},
					heading2: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading2Size,
							bold: true,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 200, after: 120 }
						}
					},
					heading3: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading3Size,
							bold: true,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 200, after: 120 }
						}
					},
					heading4: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading4Size,
							italics: true,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 200, after: 120 }
						}
					},
					heading5: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading5Size,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 200, after: 120 }
						}
					},
					heading6: {
						run: {
							font: COMPANY_STYLES.bodyFont,
							size: COMPANY_STYLES.heading6Size,
							color: COMPANY_STYLES.headingColor
						},
						paragraph: {
							spacing: { before: 200, after: 120 }
						}
					}
				}
			},
			sections: [{
				children: this.children
			}]
		});

		return await Packer.toBuffer(doc);
	}

	private async processNode(node: Content | Callout): Promise<void> {
		switch (node.type) {
			case 'heading':
				this.children.push(...this.createHeading(node));
				break;

			case 'paragraph':
				this.children.push(await this.createParagraph(node));
				break;

			case 'code':
				this.children.push(createCodeBlock(node, this.settings.codeBlockStyle));
				break;

			case 'blockquote':
				// Regular blockquote (callouts are transformed by the plugin)
				for (const child of node.children) {
					await this.processNode(child as Content);
				}
				break;

			case 'list':
				if (this.skipNextList) {
					// Skip TOC list content
					this.skipNextList = false;
				} else {
					await this.processList(node);
				}
				break;

			case 'table':
				this.children.push(createStyledTable(node, this.settings.tableStyle));
				break;

			case 'thematicBreak':
				this.children.push(new Paragraph({
					border: {
						bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' }
					},
					spacing: { before: 200, after: 200 }
				}));
				break;

			case 'callout':
				const calloutParagraphs = createCalloutParagraphs(
					node as Callout,
					this.settings.calloutStyles
				);
				this.children.push(...calloutParagraphs);
				break;

			default:
				// Skip unknown node types
				break;
		}
	}

	private createHeading(node: Heading): Paragraph[] {
		// Apply heading level offset (for frontmatter mode where body headings are nested under Step-by-Step)
		const level = Math.min(node.depth + this.headingLevelOffset, 6);
		const headingLevels: { [key: number]: typeof HeadingLevel[keyof typeof HeadingLevel] } = {
			1: HeadingLevel.HEADING_1,
			2: HeadingLevel.HEADING_2,
			3: HeadingLevel.HEADING_3,
			4: HeadingLevel.HEADING_4,
			5: HeadingLevel.HEADING_5,
			6: HeadingLevel.HEADING_6
		};

		const headingParagraph = new Paragraph({
			heading: headingLevels[level] || HeadingLevel.HEADING_6,
			children: this.processInlineContent(node.children)
		});

		// Check if this is a Table of Contents heading
		const headingText = this.extractTextFromNodes(node.children).toLowerCase();
		if (headingText.includes('table of contents') || headingText === 'toc' || headingText === 'contents') {
			// Set flag to skip the following list (TOC content)
			this.skipNextList = true;
			// Add note about generating TOC in Word
			const tocNote = new Paragraph({
				children: [
					new TextRun({
						text: '[Auto-generate TOC in Word: References → Table of Contents]',
						italics: true,
						color: '666666'
					})
				],
				spacing: { before: 120, after: 120 }
			});
			return [headingParagraph, tocNote];
		}

		return [headingParagraph];
	}

	private extractTextFromNodes(nodes: Content[]): string {
		let text = '';
		for (const node of nodes) {
			if (node.type === 'text') {
				text += node.value;
			} else if ('children' in node && Array.isArray(node.children)) {
				text += this.extractTextFromNodes(node.children as Content[]);
			}
		}
		return text;
	}

	/**
	 * Remove first H1 heading from body content
	 * The title comes from frontmatter, so body H1 is stripped and replaced with "Step-by-Step"
	 */
	private stripFirstH1(children: Content[]): Content[] {
		if (children.length === 0) return children;

		const firstNode = children[0];
		if (firstNode.type === 'heading' && (firstNode as Heading).depth === 1) {
			return children.slice(1);
		}
		return children;
	}

	/**
	 * Remove "Related Documents" section from body content
	 * When frontmatter has related_documents, we generate that section from frontmatter
	 * and don't want duplicates from the body
	 */
	private stripRelatedDocumentsSection(children: Content[]): Content[] {
		const result: Content[] = [];
		let skipUntilNextHeading = false;

		for (let i = 0; i < children.length; i++) {
			const node = children[i];

			if (node.type === 'heading') {
				const headingText = this.extractTextFromNodes((node as Heading).children).toLowerCase();

				// Check if this is a "Related Documents" heading
				if (headingText.includes('related document') || headingText === 'related') {
					skipUntilNextHeading = true;
					continue; // Skip this heading
				} else {
					// Different heading - stop skipping
					skipUntilNextHeading = false;
				}
			}

			if (!skipUntilNextHeading) {
				result.push(node);
			}
		}

		return result;
	}

	/**
	 * Merge frontmatter with extracted body sections
	 * Body sections take precedence over frontmatter values
	 */
	private mergeFrontmatterWithExtracted(
		frontmatter: Record<string, unknown>,
		extracted: ReturnType<typeof extractKBSections>
	): Record<string, unknown> {
		const kbExport = frontmatter.kb_export as KBExportFrontmatter | undefined;
		if (!kbExport) {
			return frontmatter;
		}

		// Merge: body sections take precedence over frontmatter
		const mergedKbExport: Record<string, unknown> = { ...kbExport };

		// Override with extracted body sections where present
		if (extracted.purpose !== undefined) {
			mergedKbExport.purpose = extracted.purpose;
		}
		if (extracted.scope !== undefined) {
			mergedKbExport.scope = extracted.scope;
		}
		if (extracted.prerequisites !== undefined) {
			mergedKbExport.prerequisites = extracted.prerequisites;
		}
		if (extracted.dependencies !== undefined) {
			mergedKbExport.dependencies = extracted.dependencies;
		}
		if (extracted.related_documents !== undefined) {
			mergedKbExport.related_documents = extracted.related_documents;
		}

		return {
			...frontmatter,
			kb_export: mergedKbExport
		};
	}

	private async createParagraph(node: MdParagraph): Promise<Paragraph> {
		const children = await this.processInlineContentAsync(node.children);

		return new Paragraph({
			children
		});
	}

	private processInlineContent(nodes: Content[], formatting: { bold?: boolean; italics?: boolean } = {}): (TextRun | ImageRun)[] {
		const runs: (TextRun | ImageRun)[] = [];

		for (const node of nodes) {
			switch (node.type) {
				case 'text':
					runs.push(new TextRun({
						text: node.value,
						bold: formatting.bold,
						italics: formatting.italics
					}));
					break;

				case 'strong':
					// Process children with bold formatting added
					runs.push(...this.processInlineContent(node.children, {
						...formatting,
						bold: true
					}));
					break;

				case 'emphasis':
					// Process children with italic formatting added
					runs.push(...this.processInlineContent(node.children, {
						...formatting,
						italics: true
					}));
					break;

				case 'inlineCode':
					runs.push(new TextRun({
						text: node.value,
						font: this.settings.codeBlockStyle.fontName,
						size: this.settings.codeBlockStyle.fontSize * 2, // Half-points
						bold: formatting.bold,
						italics: formatting.italics,
						shading: {
							type: ShadingType.SOLID,
							color: this.settings.codeBlockStyle.background
						}
					}));
					break;

				case 'link':
					// For now, just include the text with current formatting
					runs.push(...this.processInlineContent(node.children, formatting));
					break;

				case 'break':
					runs.push(new TextRun({ break: 1 }));
					break;

				default:
					// Handle other inline elements
					if ('value' in node && typeof node.value === 'string') {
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

	private async processInlineContentAsync(nodes: Content[]): Promise<(TextRun | ImageRun)[]> {
		const runs: (TextRun | ImageRun)[] = [];

		for (const node of nodes) {
			if (node.type === 'image' && this.imageResolver) {
				const imageData = await this.imageResolver.resolve(node.url);
				if (imageData) {
					runs.push(new ImageRun({
						data: imageData.buffer,
						transformation: {
							width: imageData.width || 400,
							height: imageData.height || 300
						},
						type: 'png'  // Will be detected from buffer
					}));
				}
			} else {
				runs.push(...this.processInlineContent([node]));
			}
		}

		return runs;
	}

	private async processList(node: List): Promise<void> {
		const isOrdered = node.ordered || false;

		for (let i = 0; i < node.children.length; i++) {
			const item = node.children[i];
			await this.processListItem(item, isOrdered, i);
		}
	}

	private async processListItem(node: ListItem, isOrdered: boolean, index: number, depth: number = 0): Promise<void> {
		for (const child of node.children) {
			if (child.type === 'paragraph') {
				const runs = await this.processInlineContentAsync(child.children);
				const indentTwips = 720 + (depth * 360);  // 0.5 inch base + 0.25 inch per level

				this.children.push(new Paragraph({
					children: [
						new TextRun({
							text: isOrdered ? `${index + 1}. ` : '• '
						}),
						...runs
					],
					indent: {
						left: indentTwips,
						hanging: 360  // Hanging indent for bullet/number
					},
					spacing: { after: 120 }  // 6pt spacing after list items
				}));
			} else if (child.type === 'list') {
				// Nested list - increment depth
				await this.processListWithDepth(child, depth + 1);
			}
		}
	}

	private async processListWithDepth(node: List, depth: number): Promise<void> {
		const isOrdered = node.ordered || false;

		for (let i = 0; i < node.children.length; i++) {
			const item = node.children[i];
			await this.processListItem(item, isOrdered, i, depth);
		}
	}
}
