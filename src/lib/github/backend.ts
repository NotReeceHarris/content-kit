/**
 * Everything the UI needs from a content repository. Implemented by the GitHub
 * API (github.ts) and by an in-memory repository for the demo (demo.ts).
 */

export interface RepoRef {
	owner: string;
	name: string;
	branch: string;
}

export interface Viewer {
	login: string;
	name: string | null;
	avatarUrl: string;
}

export interface RepoInfo {
	owner: string;
	name: string;
	defaultBranch: string;
	private: boolean;
	canPush: boolean;
}

export interface RepoList {
	/** Each as "owner/name" */
	names: string[];
	/** True when this is everything a GitHub App is installed on, not just suggestions */
	installed: boolean;
}

export interface DirEntry {
	name: string;
	path: string;
	type: 'file' | 'dir';
	sha: string;
	size: number;
	/** File text when requested; null for binary or very large files */
	text: string | null;
}

export interface FileData {
	path: string;
	sha: string;
	text: string;
}

export interface CommitChange {
	message: string;
	additions?: { path: string; content: Uint8Array }[];
	deletions?: string[];
	/** Blob sha each path must still have on the branch; null = must not exist */
	expect?: Record<string, string | null>;
}

export interface CommitResult {
	oid: string;
	url: string;
}

export interface Backend {
	readonly kind: 'github' | 'demo';
	getViewer(): Promise<Viewer>;
	listRepos(): Promise<RepoList>;
	getRepo(owner: string, name: string): Promise<RepoInfo>;
	listBranches(owner: string, name: string): Promise<string[]>;
	/** A missing folder is an empty list */
	listDir(ref: RepoRef, path: string, opts?: { text?: boolean }): Promise<DirEntry[]>;
	/** null when the file doesn't exist */
	readFile(ref: RepoRef, path: string): Promise<FileData | null>;
	readBytes(ref: RepoRef, path: string): Promise<Uint8Array>;
	/** One atomic commit; throws ConflictError if `expect` no longer holds */
	commit(ref: RepoRef, change: CommitChange): Promise<CommitResult>;
	/** Sanitised HTML for a Markdown preview */
	renderMarkdown(ref: RepoRef, text: string): Promise<string>;
}

export class ApiError extends Error {
	constructor(
		message: string,
		public status?: number
	) {
		super(message);
	}
}

/** The repository changed underneath the editor */
export class ConflictError extends Error {
	constructor(public paths: string[]) {
		super(`Changed on the branch since you opened it: ${paths.join(', ')}`);
	}
}
