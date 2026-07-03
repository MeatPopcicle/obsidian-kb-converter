import { App, TFile } from 'obsidian';
import { ImageResolver } from '../generators/docx-generator';

/**
 * Resolves Obsidian image references to actual file data
 * Searches the entire vault for images by filename
 */
export class VaultImageResolver implements ImageResolver {
	private app: App;
	private cache: Map<string, TFile | null> = new Map();

	constructor(app: App) {
		this.app = app;
	}

	/**
	 * Find and load an image from the vault
	 * @param filename - The image filename (e.g., "screenshot.png" or full path)
	 */
	async resolve(filename: string): Promise<{ buffer: ArrayBuffer; width?: number; height?: number } | null> {
		// Extract just the filename if a path was provided
		const name = filename.split('/').pop() || filename;

		// Check cache first
		let imageFile: TFile | null;
		if (this.cache.has(name)) {
			imageFile = this.cache.get(name) ?? null;
		} else {
			// Search vault for the file
			const files = this.app.vault.getFiles();
			imageFile = files.find(f => f.name === name) || null;
			// Cache the result (including null for not found)
			this.cache.set(name, imageFile);
		}

		if (!imageFile) {
			console.warn(`Image not found in vault: ${name}`);
			return null;
		}

		try {
			const buffer = await this.app.vault.readBinary(imageFile);
			const dimensions = getImageDimensions(buffer);
			return { buffer, ...dimensions };
		} catch (error) {
			console.error(`Failed to read image ${name}:`, error);
			return null;
		}
	}
}

/**
 * Read natural pixel dimensions from a raster image header.
 * Supports PNG, JPEG, GIF, and BMP; returns {} when the format is
 * unrecognized so callers fall back to default sizing.
 */
export function getImageDimensions(buffer: ArrayBuffer): { width?: number; height?: number } {
	const bytes = new DataView(buffer);
	if (buffer.byteLength < 26) return {};

	// PNG: 89 50 4E 47, IHDR width/height big-endian at offsets 16/20
	if (bytes.getUint32(0) === 0x89504e47) {
		return { width: bytes.getUint32(16), height: bytes.getUint32(20) };
	}

	// GIF: "GIF8", width/height little-endian at offsets 6/8
	if (bytes.getUint32(0) === 0x47494638) {
		return { width: bytes.getUint16(6, true), height: bytes.getUint16(8, true) };
	}

	// BMP: "BM", width/height little-endian int32 at offsets 18/22
	if (bytes.getUint16(0) === 0x424d) {
		return { width: bytes.getInt32(18, true), height: Math.abs(bytes.getInt32(22, true)) };
	}

	// JPEG: FF D8, scan segments for a start-of-frame marker (C0-CF except C4/C8/CC)
	if (bytes.getUint16(0) === 0xffd8) {
		let offset = 2;
		while (offset + 9 < buffer.byteLength) {
			if (bytes.getUint8(offset) !== 0xff) {
				offset++;
				continue;
			}
			const marker = bytes.getUint8(offset + 1);
			// Padding FF or standalone markers (no length field)
			if (marker === 0xff) {
				offset++;
				continue;
			}
			if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
				offset += 2;
				continue;
			}
			if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
				return { height: bytes.getUint16(offset + 5), width: bytes.getUint16(offset + 7) };
			}
			// Skip this segment: length field covers everything after the marker bytes
			offset += 2 + bytes.getUint16(offset + 2);
		}
	}

	return {};
}
