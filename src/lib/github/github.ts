/**
 * The GitHub backend. api.github.com allows browser CORS, so the static app
 * talks to it directly with the signed-in user's token.
 *
 * Writes use GraphQL `createCommitOnBranch`: any number of files in one atomic
 * commit, which is what makes renames and multi-file uploads safe.
 */
import { decodeUtf8, fromBase64, toBase64 } from '../utils';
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
import { fixedToken, isAppToken, type TokenProvider } from './oauth';
import { CREATE_COMMIT, headQuery, LIST_DIR } from './queries';

const API = 'https://api.github.com';

/** What a refused write usually means for someone signed in through a GitHub App */
const NOT_INSTALLED =
	' The app may not be installed on this repository, or lacks "Contents: read and write".';

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const repoUrl = (owner: string, name: string) =>
	`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
const contentsUrl = (ref: RepoRef, path: string) =>
	`${repoUrl(ref.owner, ref.name)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref.branch)}`;

interface GraphQLErrorBody {
	type?: string;
	message: string;
	path?: (string | number)[];
}

/**
 * For a path that isn't in the commit, GitHub sends a null field *and* an
 * error. That null is the answer the head query is after.
 */
const isMissingFile = (error: GraphQLErrorBody) =>
	error.type === 'NOT_FOUND' && /^repository\.ref\.target\.p\d+$/.test(error.path?.join('.') ?? '');

class GraphQLError extends ApiError {
	constructor(public errors: GraphQLErrorBody[]) {
		super(errors[0].message);
	}
}

/** Another commit landed between reading the branch head and writing to it */
function isStaleHead(error: unknown): boolean {
	return (
		error instanceof GraphQLError &&
		error.errors.some((e) => e.type === 'STALE_DATA' || /expected branch to point/i.test(e.message))
	);
}

export class GitHubBackend implements Backend {
	readonly kind = 'github';

	private tokens: TokenProvider;
	/** Whether the last request was made with a GitHub App user token */
	private app = false;

	constructor(
		tokens: string | TokenProvider,
		private onUnauthorized: () => void = () => {},
		private fetcher: typeof fetch = (input, init) => fetch(input, init)
	) {
		this.tokens = typeof tokens === 'string' ? fixedToken(tokens) : tokens;
	}

	/** Run a token step; one that finds the session over signs the user out */
	private async tokenStep<T>(step: () => Promise<T>): Promise<T> {
		try {
			return await step();
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) this.onUnauthorized();
			throw error;
		}
	}

	private async request(
		path: string,
		{ accept, ...init }: RequestInit & { accept?: string } = {}
	): Promise<Response> {
		const send = (token: string) => {
			this.app = isAppToken(token);
			return this.fetcher(`${API}${path}`, {
				...init,
				// GitHub marks responses cacheable for 60s; an editor needs them fresh
				cache: 'no-store',
				headers: {
					Authorization: `Bearer ${token}`,
					Accept: accept ?? 'application/vnd.github+json',
					'X-GitHub-Api-Version': '2022-11-28',
					...(init.body ? { 'Content-Type': 'application/json' } : {})
				}
			});
		};
		const token = await this.tokenStep(() => this.tokens.get());
		let res = await send(token);
		if (res.status === 401) {
			// it may have expired, or been replaced by another tab
			const next = await this.tokenStep(() => this.tokens.replace(token));
			if (next) res = await send(next);
		}
		if (res.status === 401) {
			this.onUnauthorized();
			throw new ApiError('Your GitHub sign-in is no longer valid. Please sign in again.', 401);
		}
		return res;
	}

	private async fail(res: Response): Promise<never> {
		if (res.headers.get('x-ratelimit-remaining') === '0') {
			throw new ApiError('GitHub API rate limit reached. Try again later.', res.status);
		}
		const body = (await res.json().catch(() => ({}))) as { message?: string };
		const hint =
			res.status === 404
				? ` Check the name, and that ${this.app ? 'the app is installed on' : 'your token can access'} this repository.`
				: res.status === 403
					? this.app
						? NOT_INSTALLED
						: ' Your token may be missing the "Contents: read and write" permission.'
					: '';
		throw new ApiError(
			`GitHub: ${body.message ?? `request failed (${res.status})`}.${hint}`,
			res.status
		);
	}

	private async json<T>(path: string, init?: RequestInit): Promise<T> {
		const res = await this.request(path, init);
		if (!res.ok) await this.fail(res);
		return (await res.json()) as T;
	}

	private async gql<T>(
		query: string,
		variables: Record<string, unknown>,
		tolerate: (error: GraphQLErrorBody) => boolean = () => false
	): Promise<T> {
		const body = await this.json<{ data?: T; errors?: GraphQLErrorBody[] }>('/graphql', {
			method: 'POST',
			body: JSON.stringify({ query, variables })
		});
		const fatal = body.errors?.filter((e) => !(body.data && tolerate(e)));
		if (fatal?.length) {
			const error = new GraphQLError(fatal);
			if (this.app && /not accessible by integration/i.test(error.message)) {
				error.message += `.${NOT_INSTALLED}`;
			}
			throw error;
		}
		return body.data as T;
	}

	async getViewer(): Promise<Viewer> {
		const user = await this.json<{ login: string; name: string | null; avatar_url: string }>(
			'/user'
		);
		return { login: user.login, name: user.name, avatarUrl: user.avatar_url };
	}

	async listRepos(): Promise<RepoList> {
		if (!isAppToken(await this.tokenStep(() => this.tokens.get()))) {
			const repos = await this.json<{ full_name: string }[]>(
				'/user/repos?per_page=100&sort=pushed'
			);
			return { names: repos.map((r) => r.full_name), installed: false };
		}
		// a GitHub App only reaches the repositories it has been installed on
		const { installations } = await this.json<{ installations: { id: number }[] }>(
			'/user/installations?per_page=100'
		);
		const names = await Promise.all(installations.map(({ id }) => this.installationRepos(id)));
		return { names: names.flat().sort((a, b) => a.localeCompare(b)), installed: true };
	}

	/** Every page: the repository picker offers nothing that isn't listed */
	private async installationRepos(id: number): Promise<string[]> {
		const names: string[] = [];
		for (let page = 1; ; page++) {
			const { repositories } = await this.json<{ repositories: { full_name: string }[] }>(
				`/user/installations/${id}/repositories?per_page=100&page=${page}`
			);
			names.push(...repositories.map((r) => r.full_name));
			if (repositories.length < 100) return names;
		}
	}

	async getRepo(owner: string, name: string): Promise<RepoInfo> {
		const repo = await this.json<{
			name: string;
			owner: { login: string };
			default_branch: string;
			private: boolean;
			permissions?: { push: boolean };
		}>(repoUrl(owner, name));
		return {
			owner: repo.owner.login,
			name: repo.name,
			defaultBranch: repo.default_branch,
			private: repo.private,
			canPush: repo.permissions?.push ?? false
		};
	}

	async listBranches(owner: string, name: string): Promise<string[]> {
		const branches = await this.json<{ name: string }[]>(
			`${repoUrl(owner, name)}/branches?per_page=100`
		);
		return branches.map((b) => b.name);
	}

	async listDir(ref: RepoRef, path: string, opts: { text?: boolean } = {}): Promise<DirEntry[]> {
		const data = await this.gql<{
			repository: {
				object: {
					entries?: {
						name: string;
						type: string;
						oid: string;
						object: { byteSize?: number; isTruncated?: boolean; text?: string | null } | null;
					}[];
				} | null;
			} | null;
		}>(LIST_DIR, {
			owner: ref.owner,
			name: ref.name,
			expression: `${ref.branch}:${path}`,
			text: opts.text ?? false
		});
		if (!data.repository) throw new ApiError('Repository not found.', 404);
		return (data.repository.object?.entries ?? [])
			.filter((e) => e.type === 'blob' || e.type === 'tree')
			.map((e): DirEntry => ({
				name: e.name,
				path: path ? `${path}/${e.name}` : e.name,
				type: e.type === 'tree' ? 'dir' : 'file',
				sha: e.oid,
				size: e.object?.byteSize ?? 0,
				text: e.object?.isTruncated ? null : (e.object?.text ?? null)
			}));
	}

	async readFile(ref: RepoRef, path: string): Promise<FileData | null> {
		const res = await this.request(contentsUrl(ref, path));
		if (res.status === 404) return null;
		if (!res.ok) await this.fail(res);
		const file = await res.json();
		if (Array.isArray(file) || file.type !== 'file') throw new ApiError(`${path} is not a file.`);
		let encoded: string = file.content;
		if (file.encoding !== 'base64') {
			// over 1 MB the contents API leaves the body out — fetch the blob itself
			const blob = await this.json<{ content: string }>(
				`${repoUrl(ref.owner, ref.name)}/git/blobs/${file.sha}`
			);
			encoded = blob.content;
		}
		const text = decodeUtf8(fromBase64(encoded));
		if (text === null) throw new ApiError(`${path} is not a UTF-8 text file.`);
		return { path, sha: file.sha, text };
	}

	async readBytes(ref: RepoRef, path: string): Promise<Uint8Array> {
		const res = await this.request(contentsUrl(ref, path), {
			accept: 'application/vnd.github.raw+json'
		});
		if (!res.ok) await this.fail(res);
		return new Uint8Array(await res.arrayBuffer());
	}

	private async head(ref: RepoRef, paths: string[]) {
		const variables: Record<string, unknown> = {
			owner: ref.owner,
			name: ref.name,
			ref: `refs/heads/${ref.branch}`
		};
		paths.forEach((p, i) => (variables[`p${i}`] = p));
		const data = await this.gql<{
			repository: {
				ref: { target: { oid: string } & Record<string, unknown> } | null;
			} | null;
		}>(headQuery(paths.length), variables, isMissingFile);
		const target = data.repository?.ref?.target;
		if (!target) {
			throw new ApiError(`Branch "${ref.branch}" not found. An empty repository needs a first commit.`);
		}
		return {
			oid: target.oid,
			files: paths.map((_, i) => (target[`p${i}`] as { oid: string } | null)?.oid ?? null)
		};
	}

	async commit(ref: RepoRef, change: CommitChange): Promise<CommitResult> {
		const expect = change.expect ?? {};
		const paths = Object.keys(expect);
		const [headline, ...rest] = change.message.split('\n');
		const body = rest.join('\n').trim();
		const fileChanges = {
			additions: (change.additions ?? []).map((a) => ({
				path: a.path,
				contents: toBase64(a.content)
			})),
			deletions: (change.deletions ?? []).map((path) => ({ path }))
		};

		for (let attempt = 1; ; attempt++) {
			const head = await this.head(ref, paths);
			const changed = paths.filter((p, i) => head.files[i] !== expect[p]);
			if (changed.length) throw new ConflictError(changed);
			try {
				const data = await this.gql<{ createCommitOnBranch: { commit: CommitResult } }>(
					CREATE_COMMIT,
					{
						input: {
							branch: {
								repositoryNameWithOwner: `${ref.owner}/${ref.name}`,
								branchName: ref.branch
							},
							message: { headline, ...(body ? { body } : {}) },
							fileChanges,
							// GitHub refuses the commit if the branch moved since the check
							expectedHeadOid: head.oid
						}
					}
				);
				return data.createCommitOnBranch.commit;
			} catch (error) {
				// an unrelated commit moved the branch: re-check the files and retry
				if (attempt < 3 && isStaleHead(error)) continue;
				throw error;
			}
		}
	}

	async renderMarkdown(_ref: RepoRef, text: string): Promise<string> {
		const res = await this.request('/markdown', {
			method: 'POST',
			body: JSON.stringify({ text, mode: 'markdown' })
		});
		if (!res.ok) await this.fail(res);
		return res.text();
	}
}
