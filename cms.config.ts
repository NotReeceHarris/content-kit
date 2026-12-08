import { defineCmsConfig } from './src/lib/config/schema';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Content Kit configuration
 * ─────────────────────────────────────────────────────────────────────────────
 *  This file configures the CMS app itself. What can be *edited* (collections,
 *  fields, media folders) is described by a `.pages.yml` file inside the
 *  content repository — see the README.
 *
 *  Every option is optional; defaults live in src/lib/config/schema.ts.
 */
export default defineCmsConfig({
	site: {
		name: 'Content Kit',
		description: 'A static CMS that commits straight to GitHub'
	},

	// Repository opened after sign-in. With a GitHub App set up below, leave
	// owner/name empty to let users pick from a list. Without one, empty means the
	// repository the app was built from (GitHub Actions). An empty branch means the
	// repository's default branch.
	repo: {
		owner: '',
		name: '',
		branch: ''
	},

	// Let signed-in users open any repository their sign-in can reach
	allowRepoSwitch: true,

	auth: {
		// Token sign-in, shown only until "Sign in with GitHub" is set up below
		allowToken: true,
		// "Sign in with GitHub": see oauth-proxy/README.md. None of these is secret.
		oauth: {
			clientId: 'Iv23liDE9Ahs9k418kLr',
			proxyUrl: 'https://content-kit-oauth.reeceharris.workers.dev',
			appSlug: 'content-kit-auth'
		}
	},

	// "Try the demo" on the sign-in screen: an in-memory repository, no GitHub needed
	demo: true
});
