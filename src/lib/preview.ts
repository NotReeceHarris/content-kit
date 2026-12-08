/** Making content's image paths displayable inside the CMS */
import { toRepoPath } from './content/paths';
import { imageUrl } from './images';
import { session } from './session.svelte';

export const isSafeImageUrl = (value: string) => /^(https?:)?\/\//i.test(value);

/**
 * Resolve a content image reference (or, with `isRepoPath`, a repository path)
 * to a URL the browser can show. null when it isn't in a media folder.
 */
export async function resolveImage(value: string, isRepoPath = false): Promise<string | null> {
	const { ref, schema, backend } = session;
	const path = isRepoPath ? value : toRepoPath(schema?.media ?? [], value);
	return ref && path ? imageUrl(backend, ref, path) : null;
}

/**
 * Prepare rendered Markdown for display: point media images at the repository
 * and open links in a new tab. DOMParser documents are inert, so nothing loads
 * or runs while the HTML is rewritten.
 */
export async function preparePreview(html: string): Promise<string> {
	const doc = new DOMParser().parseFromString(html, 'text/html');
	for (const link of doc.querySelectorAll('a[href]')) {
		link.setAttribute('target', '_blank');
		link.setAttribute('rel', 'noreferrer');
	}
	await Promise.all(
		Array.from(doc.querySelectorAll('img[src]'), async (img) => {
			const url = await resolveImage(img.getAttribute('src')!).catch(() => null);
			if (url) img.setAttribute('src', url);
		})
	);
	return doc.body.innerHTML;
}
