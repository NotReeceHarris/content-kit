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

	// Repository opened after sign-in. Leave owner/name empty to auto-detect the
	// repository the app was built from (GitHub Actions), branch empty to use the
	// repository's default branch.
	repo: {
		owner: '',
		name: '',
		branch: ''
	},

	// Let signed-in users open any repository their token can access
	allowRepoSwitch: true,

	auth: {
		allowToken: true,
		// Fill both to enable "Continue with GitHub" (see oauth-proxy/README.md)
		oauth: {
			clientId: '',
			proxyUrl: ''
		}
	},

	// "Try the demo" on the sign-in screen: an in-memory repository, no GitHub needed
	demo: true
});
