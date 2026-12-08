import { config } from './config';
import { ApiError, type Backend, type Viewer } from './github/backend';
import { DemoBackend } from './github/demo';
import { GitHubBackend } from './github/github';
import {
	authorizeUrl,
	pkceChallenge,
	randomVerifier,
	requestTokens,
	TokenSource,
	type TokenSet,
	type TokenStore
} from './github/oauth';

const TOKEN_KEY = 'ck:token';
const DEMO_KEY = 'ck:demo';
const PENDING_KEY = 'ck:oauth';

const tokenStore: TokenStore = {
	load() {
		try {
			const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null');
			return typeof saved?.token === 'string' ? saved : null;
		} catch {
			return null;
		}
	},
	save: (tokens) => localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
};

class Auth {
	viewer = $state<Viewer | null>(null);
	backend = $state.raw<Backend | null>(null);
	/** true while a stored sign-in is being restored */
	loading = $state(true);

	get oauthAvailable() {
		return Boolean(config.auth.oauth.clientId && config.auth.oauth.proxyUrl);
	}

	/** Where a GitHub App user chooses repositories; empty when not using one */
	get installUrl() {
		const slug = config.auth.oauth.appSlug;
		return this.oauthAvailable && slug
			? `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`
			: '';
	}

	async init() {
		try {
			if (config.demo && sessionStorage.getItem(DEMO_KEY)) await this.signInDemo();
			else if (tokenStore.load()) await this.connect();
			else localStorage.removeItem(TOKEN_KEY);
		} catch (error) {
			// forget a sign-in GitHub rejects, but keep it through a network failure
			if (error instanceof ApiError && error.status === 401) localStorage.removeItem(TOKEN_KEY);
		}
		this.loading = false;
	}

	/** Sign in with a personal access token */
	signInWithToken(token: string) {
		return this.signIn({ token: token.trim() });
	}

	private async signIn(tokens: TokenSet) {
		tokenStore.save(tokens);
		try {
			await this.connect();
		} catch (error) {
			localStorage.removeItem(TOKEN_KEY);
			throw error;
		}
	}

	private async connect() {
		const source = new TokenSource(tokenStore, (refreshToken) =>
			requestTokens(config.auth.oauth.proxyUrl, { refresh_token: refreshToken })
		);
		const backend: GitHubBackend = new GitHubBackend(source, () => {
			// only a live session signs out; a rejected sign-in just throws
			if (this.backend === backend) this.signOut();
		});
		const viewer = await backend.getViewer();
		sessionStorage.removeItem(DEMO_KEY);
		this.backend = backend;
		this.viewer = viewer;
	}

	async signInDemo() {
		const backend = new DemoBackend(sessionStorage);
		sessionStorage.setItem(DEMO_KEY, '1');
		this.viewer = await backend.getViewer();
		this.backend = backend;
	}

	/** Leaves the page for GitHub, which sends the user back to `redirectUri` */
	async beginOAuth(redirectUri: string) {
		const state = crypto.randomUUID();
		const verifier = randomVerifier();
		sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier }));
		const { clientId, scope, appSlug } = config.auth.oauth;
		location.href = authorizeUrl({
			clientId,
			redirectUri,
			state,
			challenge: await pkceChallenge(verifier),
			// a GitHub App takes its permissions from its own settings, not a scope
			scope: appSlug ? undefined : scope
		});
	}

	async completeOAuth(code: string, state: string) {
		const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as {
			state: string;
			verifier: string;
		} | null;
		sessionStorage.removeItem(PENDING_KEY);
		if (!pending || pending.state !== state) {
			throw new Error('This sign-in attempt is no longer valid. Please try again.');
		}
		await this.signIn(
			await requestTokens(config.auth.oauth.proxyUrl, { code, code_verifier: pending.verifier })
		);
	}

	signOut() {
		if (this.backend instanceof DemoBackend) this.backend.reset();
		sessionStorage.removeItem(DEMO_KEY);
		// leaving the demo must not throw away a stored GitHub sign-in
		if (this.backend?.kind === 'github') localStorage.removeItem(TOKEN_KEY);
		this.backend = null;
		this.viewer = null;
	}
}

export const auth = new Auth();
