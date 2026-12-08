import { config } from './config';
import { ApiError, type Backend, type Viewer } from './github/backend';
import { DemoBackend } from './github/demo';
import { GitHubBackend } from './github/github';

const TOKEN_KEY = 'ck:token';
const DEMO_KEY = 'ck:demo';
const STATE_KEY = 'ck:oauth-state';

class Auth {
	viewer = $state<Viewer | null>(null);
	backend = $state.raw<Backend | null>(null);
	/** true while a stored sign-in is being restored */
	loading = $state(true);

	get oauthAvailable() {
		return Boolean(config.auth.oauth.clientId && config.auth.oauth.proxyUrl);
	}

	async init() {
		try {
			if (config.demo && sessionStorage.getItem(DEMO_KEY)) {
				await this.signInDemo();
			} else {
				const token = localStorage.getItem(TOKEN_KEY);
				if (token) await this.signInWithToken(token);
			}
		} catch (error) {
			// forget a revoked token, but keep it through a network failure
			if (error instanceof ApiError && error.status === 401) localStorage.removeItem(TOKEN_KEY);
		}
		this.loading = false;
	}

	async signInWithToken(token: string) {
		const backend: GitHubBackend = new GitHubBackend(token.trim(), () => {
			// only a live session signs out; a rejected sign-in just throws
			if (this.backend === backend) this.signOut();
		});
		const viewer = await backend.getViewer();
		sessionStorage.removeItem(DEMO_KEY);
		localStorage.setItem(TOKEN_KEY, token.trim());
		this.backend = backend;
		this.viewer = viewer;
	}

	async signInDemo() {
		const backend = new DemoBackend(sessionStorage);
		sessionStorage.setItem(DEMO_KEY, '1');
		this.viewer = await backend.getViewer();
		this.backend = backend;
	}

	beginOAuth(redirectUri: string) {
		const state = crypto.randomUUID();
		sessionStorage.setItem(STATE_KEY, state);
		const url = new URL('https://github.com/login/oauth/authorize');
		url.searchParams.set('client_id', config.auth.oauth.clientId);
		url.searchParams.set('redirect_uri', redirectUri);
		url.searchParams.set('scope', config.auth.oauth.scope);
		url.searchParams.set('state', state);
		location.href = url.toString();
	}

	async completeOAuth(code: string, state: string) {
		const expected = sessionStorage.getItem(STATE_KEY);
		sessionStorage.removeItem(STATE_KEY);
		if (!expected || expected !== state) {
			throw new Error('OAuth state mismatch. Please try signing in again.');
		}
		const res = await fetch(config.auth.oauth.proxyUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ code })
		});
		if (!res.ok) throw new Error('Token exchange failed.');
		const data = (await res.json()) as { access_token?: string };
		if (!data.access_token) throw new Error('Token exchange returned no token.');
		await this.signInWithToken(data.access_token);
	}

	signOut() {
		if (this.backend instanceof DemoBackend) this.backend.reset();
		sessionStorage.removeItem(DEMO_KEY);
		// leaving the demo must not throw away a stored GitHub token
		if (this.backend?.kind === 'github') localStorage.removeItem(TOKEN_KEY);
		this.backend = null;
		this.viewer = null;
	}
}

export const auth = new Auth();
