/**
 * Displayable URLs for repository images. They're fetched through the API, so
 * private repositories and not-yet-deployed uploads work too.
 */
import { mimeType } from './content/paths';
import type { Backend, RepoRef } from './github/backend';
import { toBase64 } from './utils';

const cache = new Map<string, Promise<string>>();

const keyOf = (ref: RepoRef, path: string) => `${ref.owner}/${ref.name}@${ref.branch}:${path}`;

export function imageUrl(backend: Backend, ref: RepoRef, path: string): Promise<string> {
	const key = keyOf(ref, path);
	let url = cache.get(key);
	if (!url) {
		url = backend.readBytes(ref, path).then((bytes) => {
			const type = mimeType(path);
			// SVG can carry script: a data: URL keeps it out of this origin if
			// someone opens the image on its own, which a blob: URL would not
			if (type === 'image/svg+xml') return `data:${type};base64,${toBase64(bytes)}`;
			return URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
		});
		url.catch(() => cache.delete(key));
		cache.set(key, url);
	}
	return url;
}

/** Drop cached URLs: everything, or just the given paths of one repository */
export function forgetImages(ref?: RepoRef, paths?: string[]) {
	const keys = ref && paths ? paths.map((p) => keyOf(ref, p)) : [...cache.keys()];
	for (const key of keys) {
		cache.get(key)?.then(
			(url) => url.startsWith('blob:') && URL.revokeObjectURL(url),
			() => {}
		);
		cache.delete(key);
	}
}
