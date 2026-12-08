/**
 * "Sign in with GitHub" for a site with no server of its own: PKCE, the call to
 * the token-exchange proxy, and keeping an expiring token fresh.
 *
 * GitHub Apps and OAuth apps share these endpoints, so either works.
 */
import { toBase64 } from '../utils';
import { ApiError } from './backend';

export interface TokenSet {
	token: string;
	/** ms since the epoch; absent when the token doesn't expire */
	expiresAt?: number;
	refreshToken?: string;
}

export interface TokenProvider {
	/** A token to use now */
	get(): Promise<string>;
	/** GitHub rejected `token`: another one to retry with, or null */
	replace(token: string): Promise<string | null>;
}

export interface TokenStore {
	load(): TokenSet | null;
	save(tokens: TokenSet): void;
}

export type Lock = <T>(task: () => Promise<T>) => Promise<T>;

/** GitHub App user tokens only reach repositories the app is installed on */
export const isAppToken = (token: string) => token.startsWith('ghu_');

const base64Url = (bytes: Uint8Array) =>
	toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const randomVerifier = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

export async function pkceChallenge(verifier: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	return base64Url(new Uint8Array(digest));
}

export function authorizeUrl(options: {
	clientId: string;
	redirectUri: string;
	state: string;
	challenge: string;
	scope?: string;
}): string {
	const url = new URL('https://github.com/login/oauth/authorize');
	url.search = new URLSearchParams({
		client_id: options.clientId,
		redirect_uri: options.redirectUri,
		state: options.state,
		code_challenge: options.challenge,
		code_challenge_method: 'S256',
		...(options.scope ? { scope: options.scope } : {})
	}).toString();
	return url.toString();
}

/** Ask the proxy for tokens. A 401 ApiError means the session is over. */
export async function requestTokens(
	proxyUrl: string,
	grant: { code: string; code_verifier: string } | { refresh_token: string },
	fetcher: typeof fetch = (input, init) => fetch(input, init),
	now = Date.now()
): Promise<TokenSet> {
	let res: Response;
	try {
		res = await fetcher(proxyUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(grant)
		});
	} catch {
		throw new ApiError('Couldn’t reach the sign-in service. Check your connection and try again.');
	}
	const data = (await res.json().catch(() => ({}))) as {
		access_token?: string;
		expires_in?: number;
		refresh_token?: string;
		error?: string;
	};
	if (data.error === 'bad_refresh_token') {
		throw new ApiError('Your GitHub sign-in has expired. Please sign in again.', 401);
	}
	if (!res.ok || !data.access_token) {
		throw new ApiError(`GitHub sign-in failed (${data.error ?? res.status}).`);
	}
	return {
		token: data.access_token,
		...(data.expires_in ? { expiresAt: now + data.expires_in * 1000 } : {}),
		...(data.refresh_token ? { refreshToken: data.refresh_token } : {})
	};
}

/** One task at a time, across tabs where the browser supports it */
export function createLock(name: string): Lock {
	if (typeof navigator !== 'undefined' && navigator.locks) {
		return (task) => navigator.locks.request(name, task);
	}
	let tail: Promise<unknown> = Promise.resolve();
	return (task) => {
		const run = tail.then(task, task);
		tail = run.catch(() => {});
		return run;
	};
}

export const fixedToken = (token: string): TokenProvider => ({
	get: async () => token,
	replace: async () => null
});

/** Renew this long before expiry, so a token doesn't lapse mid-save */
const RENEW_EARLY_MS = 5 * 60_000;

/**
 * The stored tokens, refreshed as needed. Everything is read from the store on
 * each call, because another tab may have refreshed or signed out since.
 */
export class TokenSource implements TokenProvider {
	constructor(
		private store: TokenStore,
		private renew: (refreshToken: string) => Promise<TokenSet>,
		private lock: Lock = createLock('ck:token'),
		private now: () => number = Date.now
	) {}

	private current(): TokenSet {
		const tokens = this.store.load();
		if (!tokens) throw new ApiError('You have been signed out. Please sign in again.', 401);
		return tokens;
	}

	async get(): Promise<string> {
		const { token, expiresAt, refreshToken } = this.current();
		if (!expiresAt || !refreshToken || expiresAt - this.now() > RENEW_EARLY_MS) return token;
		return this.refresh(token, true);
	}

	async replace(rejected: string): Promise<string | null> {
		const { token, refreshToken } = this.current();
		if (token !== rejected) return token;
		if (!refreshToken) return null;
		return this.refresh(rejected, false);
	}

	/**
	 * GitHub retires the old tokens when it issues new ones, so only one caller
	 * may refresh and the rest take its result.
	 */
	private refresh(stale: string, mayKeepOld: boolean): Promise<string> {
		return this.lock(async () => {
			const before = this.current();
			if (before.token !== stale || !before.refreshToken) return before.token;
			let next: TokenSet;
			try {
				next = await this.renew(before.refreshToken);
			} catch (error) {
				const over = error instanceof ApiError && error.status === 401;
				// a passing failure doesn't matter while the old token still works
				if (mayKeepOld && !over && (before.expiresAt ?? 0) > this.now()) return before.token;
				throw error;
			}
			// signed out, or in again, while waiting: don't undo that
			const after = this.current();
			if (after.refreshToken !== before.refreshToken) return after.token;
			this.store.save(next);
			return next.token;
		});
	}
}
