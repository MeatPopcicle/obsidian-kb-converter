import {
	Document,
	Packer,
	Paragraph,
	TextRun,
	HeadingLevel,
	Table,
	BorderStyle,
	ShadingType,
	ImageRun,
	ExternalHyperlink,
	TableOfContents
} from 'docx';
import { Root, Content, Paragraph as MdParagraph, Heading, List, ListItem } from 'mdast';
import { Callout } from '../parsers/callout-plugin';
import { KBConverterSettings } from '../settings';
import { COMPANY_STYLES } from './company-styles';
import { createCalloutParagraphs } from './callout-styles';
import { createStyledTable } from './table-styles';
import { createCodeBlock } from './code-styles';
import { createFrontmatterSections } from './frontmatter-sections';
import { extractKBSections } from '../utils/section-extractor';
import { extractTextFromNodes } from '../utils/mdast-text';
import { KBExportFrontmatter } from '../types/document-schemas';

type InlineChild = TextRun | ImageRun | ExternalHyperlink;

interface InlineFormatting {
	bold?: boolean;
	italics?: boolean;
	strike?: boolean;
}

// Map file extensions to docx ImageRun types; formats the docx library
// cannot embed (webp, ico, svg without fallback) are skipped with a warning
const IMAGE_TYPE_BY_EXTENSION: Record<string, 'png' | 'jpg' | 'gif' | 'bmp'> = {
	png: 'png',
	jpg: 'jpg',
	jpeg: 'jpg',
	gif: 'gif',
	bmp: 'bmp',
};

// Maximum rendered image width in pixels (roughly page width at 96 DPI)
const MAX_IMAGE_WIDTH = 600;

export interface ImageResolver {
	resolve(filename: string): Promise<{ buffer: ArrayBuffer; width?: number; height?: number } | null>;
}

export interface GenerateOptions {
	frontmatter?: Record<string, unknown>;
	stripBodyHeader?: boolean;
	generateTableOfContents?: boolean;
}

export class DocxGenerator {
	private children: (Paragraph | Table)[] = [];
	private settings: KBConverterSettings;
	private imageResolver: ImageResolver | null;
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

			const { before, after } = createFrontmatterSections(mergedFrontmatter);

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

		// 4. Process body content (KB sections already stripped by the extractor)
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

		const buffer = await Packer.toBuffer(doc);
		// Packer returns a Node Buffer; hand back a clean ArrayBuffer slice
		return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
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
		const headingText = extractTextFromNodes(node.children).toLowerCase();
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

	private processInlineContent(nodes: Content[], formatting: InlineFormatting = {}): InlineChild[] {
		const runs: InlineChild[] = [];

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

				case 'delete':
					// GFM strikethrough
					runs.push(...this.processInlineContent(node.children, {
						...formatting,
						strike: true
					}));
					break;

				case 'inlineCode':
					runs.push(new TextRun({
						text: node.value,
						font: this.settings.codeBlockStyle.fontName,
						size: this.settings.codeBlockStyle.fontSize * 2, // Half-points
						bold: formatting.bold,
						italics: formatting.italics,
						strike: formatting.strike,
						shading: {
							type: ShadingType.SOLID,
							color: this.settings.codeBlockStyle.background
						}
					}));
					break;

				case 'link': {
					const linkText = extractTextFromNodes(node.children as Content[]) || node.url;
					if (node.url && /^[a-z][a-z0-9+.-]*:/i.test(node.url)) {
						// External URL - emit a real hyperlink
						runs.push(new ExternalHyperlink({
							link: node.url,
							children: [new TextRun({
								text: linkText,
								bold: formatting.bold,
								italics: formatting.italics,
								strike: formatting.strike,
								color: COMPANY_STYLES.linkColor,
								underline: {}
							})]
						}));
					} else {
						// Relative/anchor link - keep the text only
						runs.push(...this.processInlineContent(node.children, formatting));
					}
					break;
				}

				case 'break':
					runs.push(new TextRun({ break: 1 }));
					break;

				default:
					// Handle other inline elements
					if ('value' in node && typeof node.value === 'string') {
						runs.push(new TextRun({
							text: node.value,
							bold: formatting.bold,
							italics: formatting.italics,
							strike: formatting.strike
						}));
					}
					break;
			}
		}

		return runs;
	}

	private async processInlineContentAsync(nodes: Content[]): Promise<InlineChild[]> {
		const runs: InlineChild[] = [];

		for (const node of nodes) {
			if (node.type === 'image' && this.imageResolver) {
				const imageRun = await this.createImageRun(node.url, node.alt);
				if (imageRun) {
					runs.push(imageRun);
				}
			} else {
				runs.push(...this.processInlineContent([node]));
			}
		}

		return runs;
	}

	/**
	 * Build an ImageRun from a vault image reference.
	 * Display size preserves the natural aspect ratio; an Obsidian-style
	 * width override (![[img.png|400]], carried through the alt text) wins,
	 * otherwise natural width capped at MAX_IMAGE_WIDTH.
	 */
	private async createImageRun(url: string, alt?: string | null): Promise<ImageRun | null> {
		const extension = (url.split('.').pop() || '').toLowerCase();
		const imageType = IMAGE_TYPE_BY_EXTENSION[extension];
		if (!imageType) {
			console.warn(`[KB-Converter] Skipping image with unsupported format for DOCX: ${url}`);
			return null;
		}

		const imageData = await this.imageResolver!.resolve(url);
		if (!imageData) {
			return null;
		}

		const naturalWidth = imageData.width;
		const naturalHeight = imageData.height;
		const aspect = naturalWidth && naturalHeight ? naturalHeight / naturalWidth : 0.75;

		const requestedWidth = alt && /^\d+$/.test(alt) ? parseInt(alt) : undefined;
		const displayWidth = requestedWidth || Math.min(naturalWidth || 400, MAX_IMAGE_WIDTH);
		const displayHeight = Math.round(displayWidth * aspect);

		return new ImageRun({
			data: imageData.buffer,
			transformation: {
				width: displayWidth,
				height: displayHeight
			},
			type: imageType
		});
	}

	private async processList(node: List, depth: number = 0): Promise<void> {
		const isOrdered = node.ordered || false;
		const start = node.start ?? 1;

		for (let i = 0; i < node.children.length; i++) {
			const item = node.children[i];
			await this.processListItem(item, isOrdered, start + i, depth);
		}
	}

	private async processListItem(node: ListItem, isOrdered: boolean, itemNumber: number, depth: number): Promise<void> {
		for (const child of node.children) {
			if (child.type === 'paragraph') {
				const runs = await this.processInlineContentAsync(child.children);
				const indentTwips = 720 + (depth * 360);  // 0.5 inch base + 0.25 inch per level

				this.children.push(new Paragraph({
					children: [
						new TextRun({
							text: isOrdered ? `${itemNumber}. ` : '• '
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
				await this.processList(child, depth + 1);
			}
		}
	}
}
