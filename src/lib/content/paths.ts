/** Filenames for new entries and the mapping between repo and public media paths */
import { extname, isSafePath, joinPath, slugify } from '../utils';
import type { MediaSource } from './schema';
import type { Values } from './entry';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Expand a Pages CMS filename template: {primary}/{slug}, {field},
 * {fields.field}, {year} {month} {day} {hour} {minute} {second}.
 */
export function renderFilename(
	template: string,
	values: Values,
	primary: string,
	now = new Date()
): string {
	const clock: Record<string, string> = {
		year: String(now.getFullYear()),
		month: pad(now.getMonth() + 1),
		day: pad(now.getDate()),
		hour: pad(now.getHours()),
		minute: pad(now.getMinutes()),
		second: pad(now.getSeconds())
	};
	const lookup = (key: string) =>
		key.split('.').reduce<unknown>((v, k) => (v as Values | undefined)?.[k], values);

	const name = template.replace(/\{([^{}]+)\}/g, (_, token: string) => {
		if (token in clock) return clock[token];
		const key =
			token === 'primary' || token === 'slug' ? primary : token.replace(/^fields\./, '');
		const value = lookup(key);
		const slug = value === undefined || value === null ? '' : slugify(String(value));
		return slug || 'untitled';
	});
	return name.replace(/^\/+/, '');
}

/** Full path for a file inside `folder`, or null if the name would escape it */
export function entryPath(folder: string, name: string): string | null {
	const trimmed = name.trim();
	return isSafePath(trimmed) ? joinPath(folder, trimmed) : null;
}

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'ico'];

/** Pages CMS media `categories` */
export const CATEGORY_EXTENSIONS: Record<string, string[]> = {
	image: IMAGE_EXTENSIONS,
	document: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'ppt', 'pptx'],
	video: ['mp4', 'webm', 'mov', 'avi', 'mkv'],
	audio: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'],
	compressed: ['zip', 'rar', '7z', 'tar', 'gz'],
	code: ['js', 'ts', 'html', 'css', 'json', 'yml', 'yaml', 'xml'],
	font: ['ttf', 'otf', 'woff', 'woff2'],
	spreadsheet: ['csv', 'xls', 'xlsx', 'ods']
};

export function isImage(path: string): boolean {
	return IMAGE_EXTENSIONS.includes(extname(path));
}

export function mimeType(path: string): string {
	const ext = extname(path);
	if (ext === 'svg') return 'image/svg+xml';
	if (ext === 'jpg') return 'image/jpeg';
	if (ext === 'ico') return 'image/x-icon';
	return IMAGE_EXTENSIONS.includes(ext) ? `image/${ext}` : 'application/octet-stream';
}

/** Upload names are slugified so they never need escaping in Markdown */
export function safeUploadName(name: string, taken: Set<string> = new Set()): string {
	const ext = extname(name);
	const stem = slugify(ext ? name.slice(0, -(ext.length + 1)) : name) || 'file';
	const suffix = ext ? `.${ext}` : '';
	let candidate = stem + suffix;
	for (let i = 2; taken.has(candidate); i++) candidate = `${stem}-${i}${suffix}`;
	return candidate;
}

/** Repository path → the path written into content */
export function toPublicPath(source: MediaSource, repoPath: string): string {
	return `${source.output}/${repoPath.slice(source.input.length + 1)}`;
}

/** The path written into content → repository path, null if not in any media folder */
export function toRepoPath(sources: MediaSource[], value: string): string | null {
	// longest output first, so "/media/docs" wins over "/media"
	const ordered = [...sources].sort((a, b) => b.output.length - a.output.length);
	for (const source of ordered) {
		const prefix = `${source.output}/`;
		if (!value.startsWith(prefix)) continue;
		let rest = value.slice(prefix.length).split(/[?#]/)[0];
		try {
			rest = decodeURIComponent(rest);
		} catch {
			// keep it as written
		}
		return isSafePath(rest) ? `${source.input}/${rest}` : null;
	}
	return null;
}
