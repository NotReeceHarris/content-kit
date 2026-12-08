/** An in-memory repository with the same behaviour as the GitHub backend */
import { decodeUtf8, encodeUtf8, fromBase64, gitBlobSha, toBase64 } from '../utils';
import {
	ApiError,
	ConflictError,
	type Backend,
	type CommitChange,
	type CommitResult,
	type DirEntry,
	type FileData,
	type RepoInfo,
	type RepoList,
	type RepoRef,
	type Viewer
} from './backend';
import { renderDemoMarkdown } from './demo-markdown';
import { SEED } from './demo-seed';

const STORAGE_KEY = 'ck:demo-files';

export const DEMO_REPO = { owner: 'demo', name: 'site', branch: 'main' };

export class DemoBackend implements Backend {
	readonly kind = 'demo';
	private files = new Map<string, Uint8Array>();
	private commits = 0;

	/** Pass a Storage to keep edits across reloads */
	constructor(
		private storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
		seed: Record<string, string> = SEED
	) {
		try {
			const saved = storage?.getItem(STORAGE_KEY);
			if (saved) {
				for (const [path, data] of Object.entries(JSON.parse(saved) as Record<string, string>)) {
					this.files.set(path, fromBase64(data));
				}
				return;
			}
		} catch {
			// fall through to a fresh seed
		}
		for (const [path, text] of Object.entries(seed)) this.files.set(path, encodeUtf8(text));
	}

	reset() {
		this.storage?.removeItem(STORAGE_KEY);
	}

	private persist() {
		try {
			const entries = [...this.files].map(([path, bytes]) => [path, toBase64(bytes)]);
			this.storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
		} catch {
			// over quota: edits still work until the tab is reloaded
		}
	}

	async getViewer(): Promise<Viewer> {
		return { login: 'demo', name: 'Demo user', avatarUrl: '' };
	}

	async listRepos(): Promise<RepoList> {
		return { names: [`${DEMO_REPO.owner}/${DEMO_REPO.name}`], installed: false };
	}

	async getRepo(): Promise<RepoInfo> {
		const { owner, name, branch } = DEMO_REPO;
		return { owner, name, defaultBranch: branch, private: false, canPush: true };
	}

	async listBranches(): Promise<string[]> {
		return [DEMO_REPO.branch];
	}

	async listDir(_ref: RepoRef, path: string, opts: { text?: boolean } = {}): Promise<DirEntry[]> {
		const prefix = path ? `${path}/` : '';
		const entries = new Map<string, DirEntry>();
		for (const [file, bytes] of this.files) {
			if (!file.startsWith(prefix)) continue;
			const [name, ...deeper] = file.slice(prefix.length).split('/');
			const isDir = deeper.length > 0;
			entries.set(name, {
				name,
				path: prefix + name,
				type: isDir ? 'dir' : 'file',
				sha: isDir ? '' : await gitBlobSha(bytes),
				size: isDir ? 0 : bytes.length,
				text: !isDir && opts.text ? decodeUtf8(bytes) : null
			});
		}
		return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
	}

	async readFile(_ref: RepoRef, path: string): Promise<FileData | null> {
		const bytes = this.files.get(path);
		if (!bytes) return null;
		const text = decodeUtf8(bytes);
		if (text === null) throw new ApiError(`${path} is not a UTF-8 text file.`);
		return { path, sha: await gitBlobSha(bytes), text };
	}

	async readBytes(_ref: RepoRef, path: string): Promise<Uint8Array> {
		const bytes = this.files.get(path);
		if (!bytes) throw new ApiError(`${path} not found.`, 404);
		return bytes;
	}

	async commit(_ref: RepoRef, change: CommitChange): Promise<CommitResult> {
		const changed: string[] = [];
		for (const [path, sha] of Object.entries(change.expect ?? {})) {
			const bytes = this.files.get(path);
			if ((bytes ? await gitBlobSha(bytes) : null) !== sha) changed.push(path);
		}
		if (changed.length) throw new ConflictError(changed);
		for (const path of change.deletions ?? []) this.files.delete(path);
		for (const { path, content } of change.additions ?? []) this.files.set(path, content);
		this.persist();
		return { oid: `demo-${++this.commits}`, url: '' };
	}

	async renderMarkdown(_ref: RepoRef, text: string): Promise<string> {
		return renderDemoMarkdown(text);
	}
}
