import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '$lib/github/backend';
import {
	authorizeUrl,
	createLock,
	pkceChallenge,
	randomVerifier,
	requestTokens,
	TokenSource,
	type TokenSet
} from '$lib/github/oauth';

const NOW = 1_000_000_000;
const HOUR = 3_600_000;

describe('authorisation request', () => {
	it('derives the PKCE challenge as in RFC 7636, appendix B', async () => {
		await expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
			'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
		);
	});

	it('makes verifiers of a valid length and alphabet', () => {
		expect(randomVerifier()).toMatch(/^[\w-]{43}$/);
		expect(randomVerifier()).not.toBe(randomVerifier());
	});

	it('sends the challenge, and a scope only when given one', () => {
		const base = { clientId: 'cid', redirectUri: 'https://a.io/x/auth/callback', state: 's' };
		const url = new URL(authorizeUrl({ ...base, challenge: 'c' }));
		expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			client_id: 'cid',
			redirect_uri: base.redirectUri,
			state: 's',
			code_challenge: 'c',
			code_challenge_method: 'S256'
		});
		expect(authorizeUrl({ ...base, challenge: 'c', scope: 'repo' })).toContain('scope=repo');
	});
});

describe('requestTokens', () => {
	const answer = (body: unknown, status = 200) =>
		vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
	const ask = (fetcher: typeof fetch) =>
		requestTokens('https://proxy', { refresh_token: 'r' }, fetcher, NOW);

	it('turns a lifetime into an expiry time', async () => {
		await expect(
			ask(answer({ access_token: 'a', expires_in: 28800, refresh_token: 'b' }))
		).resolves.toEqual({ token: 'a', expiresAt: NOW + 8 * HOUR, refreshToken: 'b' });
	});

	it('accepts a token that never expires', async () => {
		await expect(ask(answer({ access_token: 'a' }))).resolves.toEqual({ token: 'a' });
	});

	it('marks only a dead refresh token as the end of the session', async () => {
		await expect(ask(answer({ error: 'bad_refresh_token' }, 400))).rejects.toMatchObject({
			status: 401
		});
		for (const fetcher of [
			answer({ error: 'github_unreachable' }, 502),
			answer({ error: 'incorrect_client_credentials' }, 400),
			vi.fn(async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch
		]) {
			const error = await ask(fetcher).catch((e) => e);
			expect(error).toBeInstanceOf(ApiError);
			expect(error.status).toBeUndefined();
		}
	});
});

describe('TokenSource', () => {
	const old: TokenSet = { token: 'old', expiresAt: NOW + HOUR, refreshToken: 'r1' };
	const next: TokenSet = { token: 'new', expiresAt: NOW + 8 * HOUR, refreshToken: 'r2' };
	const expiring = { ...old, expiresAt: NOW + 60_000 };
	const expired = { ...old, expiresAt: NOW - 1 };
	const over = () => Promise.reject(new ApiError('expired', 401));
	const offline = () => Promise.reject(new ApiError('offline'));

	function setup(initial: TokenSet | null, renew = vi.fn(async (_: string) => next)) {
		const saved = { value: initial };
		const store = {
			load: () => saved.value,
			save: (tokens: TokenSet) => void (saved.value = tokens)
		};
		const source = new TokenSource(store, renew, createLock('test'), () => NOW);
		return { source, saved, renew };
	}

	it('uses a token that has time left', async () => {
		const { source, renew } = setup(old);
		await expect(source.get()).resolves.toBe('old');
		expect(renew).not.toHaveBeenCalled();
	});

	it('never refreshes a token without an expiry', async () => {
		const { source, renew } = setup({ token: 'pat' });
		await expect(source.get()).resolves.toBe('pat');
		await expect(source.replace('pat')).resolves.toBeNull();
		expect(renew).not.toHaveBeenCalled();
	});

	it('refreshes once however many requests are waiting', async () => {
		const { source, saved, renew } = setup(expiring);
		await expect(Promise.all([source.get(), source.get(), source.get()])).resolves.toEqual([
			'new',
			'new',
			'new'
		]);
		expect(renew).toHaveBeenCalledExactlyOnceWith('r1');
		expect(saved.value).toEqual(next);
	});

	it('takes a token another tab has already refreshed', async () => {
		const { source, renew } = setup(next);
		await expect(source.replace('old')).resolves.toBe('new');
		expect(renew).not.toHaveBeenCalled();
	});

	it('refreshes a token GitHub rejected', async () => {
		const { source } = setup(old);
		await expect(source.replace('old')).resolves.toBe('new');
	});

	it('keeps a working token through a passing failure', async () => {
		const { source, saved } = setup(expiring, vi.fn(offline));
		await expect(source.get()).resolves.toBe('old');
		expect(saved.value).toEqual(expiring);
	});

	it('reports the failure once the token has run out', async () => {
		const { source } = setup(expired, vi.fn(offline));
		await expect(source.get()).rejects.toThrow('offline');
	});

	it('does not read a passing failure as sign-out after a rejection', async () => {
		const { source } = setup(old, vi.fn(offline));
		await expect(source.replace('old')).rejects.toThrow('offline');
	});

	it('ends the session when the refresh token is dead', async () => {
		const { source } = setup(expiring, vi.fn(over));
		await expect(source.get()).rejects.toMatchObject({ status: 401 });
	});

	it('is signed out once the store is empty', async () => {
		const { source } = setup(null);
		await expect(source.get()).rejects.toMatchObject({ status: 401 });
	});

	it('does not undo a sign-out that happens during a refresh', async () => {
		const state = setup(
			expiring,
			vi.fn(async () => {
				state.saved.value = null;
				return next;
			})
		);
		await expect(state.source.get()).rejects.toMatchObject({ status: 401 });
		expect(state.saved.value).toBeNull();
	});
});
