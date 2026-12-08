import { buildSchema, parse, validate } from 'graphql';
import { schema as githubSchema } from '@octokit/graphql-schema';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, ConflictError } from '$lib/github/backend';
import { DemoBackend, DEMO_REPO } from '$lib/github/demo';
import { renderDemoMarkdown } from '$lib/github/demo-markdown';
import { GitHubBackend } from '$lib/github/github';
import { CREATE_COMMIT, headQuery, LIST_DIR } from '$lib/github/queries';
import { encodeUtf8, gitBlobSha, toBase64 } from '$lib/utils';

const ref = { owner: 'o', name: 'r', branch: 'main' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A backend whose fetch answers from a queue and records requests */
function backend(...responses: Response[]) {
	const calls: { url: string; body: any }[] = [];
	const unauthorized = vi.fn();
	const fetcher = vi.fn(async (url: any, init: any) => {
		calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
		return responses.shift()!;
	});
	return { api: new GitHubBackend('t', unauthorized, fetcher as typeof fetch), calls, unauthorized };
}

/** GitHub's answer for a path that isn't in the commit (captured from the live API) */
const missing = {
	type: 'NOT_FOUND',
	path: ['repository', 'ref', 'target', 'p0'],
	message: "Could not resolve file for path 'a.md'."
};
const head = (oid: string, file: string | null) =>
	reply({
		data: { repository: { ref: { target: { oid, p0: file && { oid: file } } } } },
		...(file ? {} : { errors: [missing] })
	});
const committed = () =>
	reply({ data: { createCommitOnBranch: { commit: { oid: 'new', url: 'u' } } } });
const stale = () => reply({ errors: [{ type: 'STALE_DATA', message: 'moved' }] });

const change = {
	message: 'Update a\n\nlonger note',
	additions: [{ path: 'a.md', content: encodeUtf8('héllo') }],
	expect: { 'a.md': 'sha1' }
};

describe('GraphQL documents', () => {
	const githubTypes = buildSchema(githubSchema.idl);

	it.each([
		['list directory', LIST_DIR],
		['branch head', headQuery(2)],
		['branch head without paths', headQuery(0)],
		['create commit', CREATE_COMMIT]
	])('%s is valid against GitHub’s schema', (_, query) => {
		expect(validate(githubTypes, parse(query)).map((e) => e.message)).toEqual([]);
	});
});

describe('GitHub commits', () => {
	it('commits atomically against the head it checked', async () => {
		const { api, calls } = backend(head('h1', 'sha1'), committed());
		await expect(api.commit(ref, change)).resolves.toEqual({ oid: 'new', url: 'u' });
		expect(calls[0].body.variables).toMatchObject({ ref: 'refs/heads/main', p0: 'a.md' });
		expect(calls[1].body.variables.input).toEqual({
			branch: { repositoryNameWithOwner: 'o/r', branchName: 'main' },
			message: { headline: 'Update a', body: 'longer note' },
			fileChanges: {
				additions: [{ path: 'a.md', contents: toBase64(encodeUtf8('héllo')) }],
				deletions: []
			},
			expectedHeadOid: 'h1'
		});
	});

	it('refuses to write over a file that changed', async () => {
		const { api, calls } = backend(head('h1', 'other'));
		await expect(api.commit(ref, change)).rejects.toBeInstanceOf(ConflictError);
		expect(calls).toHaveLength(1);
	});

	it('refuses to create a file that already exists', async () => {
		const { api } = backend(head('h1', 'x'));
		await expect(api.commit(ref, { ...change, expect: { 'a.md': null } })).rejects.toBeInstanceOf(
			ConflictError
		);
	});

	it('creates a new file although GitHub reports the missing path as an error', async () => {
		const { api } = backend(head('h1', null), committed());
		await expect(api.commit(ref, { ...change, expect: { 'a.md': null } })).resolves.toBeTruthy();
	});

	it('treats a file deleted upstream as a conflict', async () => {
		const { api } = backend(head('h1', null));
		await expect(api.commit(ref, change)).rejects.toBeInstanceOf(ConflictError);
	});

	it.each([
		['another error type', { ...missing, type: 'FORBIDDEN' }],
		['a missing repository', { type: 'NOT_FOUND', path: ['repository'], message: 'nope' }]
	])('does not swallow %s', async (_, error) => {
		const { api, calls } = backend(reply({ data: { repository: null }, errors: [error] }));
		await expect(api.commit(ref, change)).rejects.toThrow(error.message);
		expect(calls).toHaveLength(1);
	});

	it('retries when an unrelated commit moves the branch', async () => {
		const { api, calls } = backend(head('h1', 'sha1'), stale(), head('h2', 'sha1'), committed());
		await api.commit(ref, change);
		expect(calls[3].body.variables.input.expectedHeadOid).toBe('h2');
	});

	it('re-checks the file on retry', async () => {
		const { api } = backend(head('h1', 'sha1'), stale(), head('h2', 'sha2'));
		await expect(api.commit(ref, change)).rejects.toBeInstanceOf(ConflictError);
	});

	it('gives up after three stale heads', async () => {
		const { api, calls } = backend(
			head('h', 'sha1'), stale(),
			head('h', 'sha1'), stale(),
			head('h', 'sha1'), stale()
		);
		await expect(api.commit(ref, change)).rejects.toThrow('moved');
		expect(calls).toHaveLength(6);
	});

	it('reports a missing branch', async () => {
		const { api } = backend(reply({ data: { repository: { ref: null } } }));
		await expect(api.commit(ref, change)).rejects.toThrow(/not found/);
	});
});

describe('GitHub reads', () => {
	it('reads a file as exact UTF-8, keeping a BOM', async () => {
		const content = toBase64(encodeUtf8('\uFEFFhi'));
		const { api, calls } = backend(
			reply({ type: 'file', encoding: 'base64', content, sha: 's' })
		);
		await expect(api.readFile(ref, 'dir/a b#.md')).resolves.toEqual({
			path: 'dir/a b#.md',
			sha: 's',
			text: '\uFEFFhi'
		});
		expect(calls[0].url).toBe(
			'https://api.github.com/repos/o/r/contents/dir/a%20b%23.md?ref=main'
		);
	});

	it('fetches the blob for files over 1 MB', async () => {
		const { api } = backend(
			reply({ type: 'file', encoding: 'none', content: '', sha: 's' }),
			reply({ content: toBase64(encodeUtf8('big')) })
		);
		expect((await api.readFile(ref, 'a'))?.text).toBe('big');
	});

	it('refuses to open binary files as text', async () => {
		const content = toBase64(new Uint8Array([0xff, 0xfe, 0x00]));
		const { api } = backend(reply({ type: 'file', encoding: 'base64', content, sha: 's' }));
		await expect(api.readFile(ref, 'a')).rejects.toThrow(/UTF-8/);
	});

	it('returns null for a missing file and an empty list for a missing folder', async () => {
		const { api } = backend(reply({}, 404), reply({ data: { repository: { object: null } } }));
		await expect(api.readFile(ref, 'a')).resolves.toBeNull();
		await expect(api.listDir(ref, 'nope')).resolves.toEqual([]);
	});

	it('drops truncated text instead of returning part of a file', async () => {
		const entry = {
			name: 'a.md',
			type: 'blob',
			oid: 's',
			object: { byteSize: 9, isTruncated: true, text: 'par' }
		};
		const { api } = backend(reply({ data: { repository: { object: { entries: [entry] } } } }));
		const [file] = await api.listDir(ref, 'p', { text: true });
		expect(file).toMatchObject({ path: 'p/a.md', text: null });
	});

	it('signals a rejected token', async () => {
		const { api, unauthorized } = backend(reply({}, 401));
		await expect(api.getViewer()).rejects.toBeInstanceOf(ApiError);
		expect(unauthorized).toHaveBeenCalled();
	});
});

describe('GitHub sign-in tokens', () => {
	const user = () => reply({ login: 'u', name: null, avatar_url: '' });

	/** A backend over a token provider, recording which token each request used */
	function withProvider(
		provider: { get: () => Promise<string>; replace: () => Promise<string | null> },
		...responses: Response[]
	) {
		const used: string[] = [];
		const unauthorized = vi.fn();
		const fetcher = vi.fn(async (_: any, init: any) => {
			used.push(init.headers.Authorization.replace('Bearer ', ''));
			return responses.shift()!;
		});
		return { api: new GitHubBackend(provider, unauthorized, fetcher as typeof fetch), used, unauthorized };
	}

	it('retries a rejected request with a renewed token', async () => {
		const { api, used, unauthorized } = withProvider(
			{ get: async () => 'a', replace: async () => 'b' },
			reply({}, 401),
			user()
		);
		await expect(api.getViewer()).resolves.toMatchObject({ login: 'u' });
		expect(used).toEqual(['a', 'b']);
		expect(unauthorized).not.toHaveBeenCalled();
	});

	it('signs out when the renewed token is rejected too', async () => {
		const { api, used, unauthorized } = withProvider(
			{ get: async () => 'a', replace: async () => 'b' },
			reply({}, 401),
			reply({}, 401)
		);
		await expect(api.getViewer()).rejects.toMatchObject({ status: 401 });
		expect(used).toHaveLength(2);
		expect(unauthorized).toHaveBeenCalledOnce();
	});

	it.each([
		['signs out when the session is over', new ApiError('over', 401), 1],
		['stays signed in when renewal fails for now', new ApiError('offline'), 0]
	])('%s', async (_, failure, times) => {
		const { api, used, unauthorized } = withProvider({
			get: () => Promise.reject(failure),
			replace: async () => null
		});
		await expect(api.getViewer()).rejects.toBe(failure);
		expect(used).toEqual([]);
		expect(unauthorized).toHaveBeenCalledTimes(times);
	});

	/** A GitHub App backend that answers by path, since installations load in parallel */
	function installedOn(repos: Record<number, string[]>) {
		const calls: string[] = [];
		const fetcher = vi.fn(async (input: any) => {
			const url = new URL(String(input));
			calls.push(url.pathname + url.search);
			const id = /installations\/(\d+)\//.exec(url.pathname)?.[1];
			if (!id) return reply({ installations: Object.keys(repos).map((k) => ({ id: Number(k) })) });
			const start = (Number(url.searchParams.get('page')) - 1) * 100;
			const page = repos[Number(id)].slice(start, start + 100);
			return reply({ repositories: page.map((full_name) => ({ full_name })) });
		});
		return { api: new GitHubBackend('ghu_x', () => {}, fetcher as typeof fetch), calls };
	}

	it('lists what a GitHub App is installed on, in name order', async () => {
		const { api, calls } = installedOn({ 1: ['b/two'], 2: ['C/three', 'a/one'] });
		await expect(api.listRepos()).resolves.toEqual({
			names: ['a/one', 'b/two', 'C/three'],
			installed: true
		});
		expect(calls).toEqual([
			'/user/installations?per_page=100',
			'/user/installations/1/repositories?per_page=100&page=1',
			'/user/installations/2/repositories?per_page=100&page=1'
		]);
	});

	it('reads every page of a large installation', async () => {
		const all = Array.from({ length: 201 }, (_, i) => `a/repo-${i}`);
		const { api, calls } = installedOn({ 1: all });
		const { names } = await api.listRepos();
		expect(new Set(names)).toEqual(new Set(all));
		expect(calls).toHaveLength(4);
	});

	it('reports an app that is installed nowhere', async () => {
		const { api } = installedOn({});
		await expect(api.listRepos()).resolves.toEqual({ names: [], installed: true });
	});

	it('only suggests repositories for other tokens', async () => {
		const { api, calls } = backend(reply([{ full_name: 'a/one' }]));
		await expect(api.listRepos()).resolves.toEqual({ names: ['a/one'], installed: false });
		expect(calls[0].url).toContain('/user/repos?');
	});

	it('explains a refused write by a GitHub App', async () => {
		const refused = reply({
			errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible by integration' }]
		});
		const { api } = withProvider(
			{ get: async () => 'ghu_x', replace: async () => null },
			head('h1', 'sha1'),
			refused
		);
		await expect(api.commit(ref, change)).rejects.toThrow(/not be installed on this repository/);
	});
});

describe('demo repository', () => {
	it('uses real git blob ids', async () => {
		// `echo hello | git hash-object --stdin`
		expect(await gitBlobSha(encodeUtf8('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
	});

	it('enforces the same conflict rules', async () => {
		const demo = new DemoBackend(undefined, { 'a/b.md': 'one' });
		const file = (await demo.readFile(DEMO_REPO, 'a/b.md'))!;
		const write = (sha: string | null) =>
			demo.commit(DEMO_REPO, {
				message: 'm',
				additions: [{ path: 'a/b.md', content: encodeUtf8('two') }],
				expect: { 'a/b.md': sha }
			});
		await write(file.sha);
		await expect(write(file.sha)).rejects.toBeInstanceOf(ConflictError);
		await expect(write(null)).rejects.toBeInstanceOf(ConflictError);
		expect(await demo.listDir(DEMO_REPO, '')).toMatchObject([{ name: 'a', type: 'dir' }]);
	});

	it('never lets Markdown inject markup', () => {
		const html = renderDemoMarkdown(
			'<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n![a" onload="b](/m.png)'
		);
		expect(html).not.toContain('<img src=x');
		expect(html).not.toContain('javascript:');
		expect(html).not.toContain('onload="');
	});
});
