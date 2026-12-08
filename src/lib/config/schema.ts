/**
 * App configuration (cms.config.ts). Content structure is *not* configured
 * here — that lives in the content repository (see $lib/content/schema.ts).
 */

export interface CmsConfig {
	site: {
		name: string;
		description: string;
	};
	repo: {
		owner: string;
		name: string;
		/** Empty = the repository's default branch */
		branch: string;
	};
	/** Allow opening repositories other than the configured one */
	allowRepoSwitch: boolean;
	/** Path of the content configuration file inside the content repository */
	configPath: string;
	auth: {
		/** Personal access token sign-in, shown only while `oauth` is not set up */
		allowToken: boolean;
		/** "Sign in with GitHub", through a GitHub App or an OAuth app */
		oauth: {
			clientId: string;
			/** Token-exchange proxy (oauth-proxy/worker.js) */
			proxyUrl: string;
			/** GitHub App only: its URL name, as in github.com/apps/<appSlug> */
			appSlug: string;
			/** OAuth app only: `repo` covers private repositories, `public_repo` only public ones */
			scope: string;
		};
	};
	demo: boolean;
}

type DeepPartial<T> = {
	[K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

export type UserCmsConfig = DeepPartial<CmsConfig>;

export function defineCmsConfig(config: UserCmsConfig): UserCmsConfig {
	return config;
}

export const defaultConfig: CmsConfig = {
	site: { name: 'Content Kit', description: 'A static CMS that commits straight to GitHub' },
	repo: { owner: '', name: '', branch: '' },
	allowRepoSwitch: true,
	configPath: '.pages.yml',
	auth: { allowToken: true, oauth: { clientId: '', proxyUrl: '', appSlug: '', scope: 'repo' } },
	demo: true
};

export function mergeConfig(user: UserCmsConfig): CmsConfig {
	const result = structuredClone(defaultConfig) as unknown as Record<string, unknown>;
	const apply = (target: Record<string, unknown>, over: Record<string, unknown>) => {
		for (const [key, value] of Object.entries(over)) {
			if (value === undefined) continue;
			const current = target[key];
			if (value && typeof value === 'object' && current && typeof current === 'object') {
				apply(current as Record<string, unknown>, value as Record<string, unknown>);
			} else {
				target[key] = value;
			}
		}
	};
	apply(result, user as Record<string, unknown>);
	return result as unknown as CmsConfig;
}

/**
 * Fill empty repo.owner/name from the "owner/name" GITHUB_REPOSITORY value.
 * Not when users can pick from a GitHub App's repository list instead.
 */
export function applyRepoFallback(config: CmsConfig, repository: string): void {
	if (config.repo.owner && config.repo.name) return;
	const { clientId, proxyUrl, appSlug } = config.auth.oauth;
	if (config.allowRepoSwitch && clientId && proxyUrl && appSlug) return;
	const [owner, name] = repository.split('/');
	if (owner && name) {
		config.repo.owner ||= owner;
		config.repo.name ||= name;
	}
}
