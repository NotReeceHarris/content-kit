import { describe, expect, it } from 'vitest';
import { applyRepoFallback, mergeConfig, type UserCmsConfig } from '$lib/config/schema';

const app = { clientId: 'cid', proxyUrl: 'https://proxy', appSlug: 'my-app' };

function repoAfterBuild(user: UserCmsConfig) {
	const config = mergeConfig(user);
	applyRepoFallback(config, 'me/cms');
	return `${config.repo.owner}/${config.repo.name}`;
}

describe('repository opened after sign-in', () => {
	it('is the one the app was built from', () => {
		expect(repoAfterBuild({})).toBe('me/cms');
	});

	it('is left to the user when a GitHub App can list the choices', () => {
		expect(repoAfterBuild({ auth: { oauth: app } })).toBe('/');
	});

	it('is still the configured one when set', () => {
		const repo = { owner: 'them', name: 'site' };
		expect(repoAfterBuild({ repo, auth: { oauth: app } })).toBe('them/site');
	});

	it('is still filled in when switching is off, as there is no list then', () => {
		expect(repoAfterBuild({ allowRepoSwitch: false, auth: { oauth: app } })).toBe('me/cms');
	});

	it.each([
		['an OAuth app', { ...app, appSlug: '' }],
		['an app that is only partly set up', { ...app, clientId: '' }]
	])('is still filled in for %s', (_, oauth) => {
		expect(repoAfterBuild({ auth: { oauth } })).toBe('me/cms');
	});
});
