/** The open repository and its content configuration */
import { auth } from './auth.svelte';
import { config } from './config';
import { parseCmsSchema, type CmsSchema } from './content/schema';
import type { Backend, RepoInfo, RepoRef } from './github/backend';
import { DEMO_REPO } from './github/demo';
import { forgetImages } from './images';

const REPO_KEY = 'ck:repo';

class Session {
	ref = $state.raw<RepoRef | null>(null);
	info = $state.raw<RepoInfo | null>(null);
	branches = $state.raw<string[]>([]);
	/** null when the repository has no (valid) configuration file */
	schema = $state.raw<CmsSchema | null>(null);
	configFile = $state.raw<{ sha: string; text: string } | null>(null);
	configError = $state<string | null>(null);
	status = $state<'closed' | 'loading' | 'ready' | 'error'>('closed');
	error = $state<string | null>(null);
	private generation = 0;

	get backend(): Backend {
		if (!auth.backend) throw new Error('Not signed in.');
		return auth.backend;
	}

	/** "owner/name@branch" — pages remount when this changes */
	get key(): string {
		return this.ref ? `${this.ref.owner}/${this.ref.name}@${this.ref.branch}` : '';
	}

	/** The repository to open straight after sign-in, if there is one */
	initialRepo(): { owner: string; name: string; branch?: string } | null {
		if (auth.backend?.kind === 'demo') return DEMO_REPO;
		if (config.allowRepoSwitch) {
			try {
				const stored = JSON.parse(localStorage.getItem(REPO_KEY) ?? 'null');
				if (stored?.owner && stored?.name) return stored;
			} catch {
				// ignore a corrupted value
			}
		}
		return config.repo.owner && config.repo.name ? config.repo : null;
	}

	async open(owner: string, name: string, branch?: string) {
		const generation = ++this.generation;
		const backend = this.backend;
		this.status = 'loading';
		this.error = null;
		try {
			const info = await backend.getRepo(owner, name);
			const ref = { owner: info.owner, name: info.name, branch: branch || info.defaultBranch };
			const [branches, loaded] = await Promise.all([
				backend.listBranches(ref.owner, ref.name),
				this.readConfig(backend, ref)
			]);
			if (generation !== this.generation) return;
			forgetImages();
			this.info = info;
			this.ref = ref;
			this.branches = branches;
			this.applyConfig(loaded);
			this.status = 'ready';
			if (backend.kind === 'github') localStorage.setItem(REPO_KEY, JSON.stringify(ref));
		} catch (error) {
			if (generation !== this.generation) return;
			this.error = error instanceof Error ? error.message : 'Could not open the repository.';
			this.status = 'error';
		}
	}

	private readConfig(backend: Backend, ref: RepoRef) {
		return backend.readFile(ref, config.configPath);
	}

	private applyConfig(file: { sha: string; text: string } | null) {
		this.configFile = file;
		this.configError = null;
		this.schema = null;
		if (!file) return;
		try {
			this.schema = parseCmsSchema(file.text);
		} catch (error) {
			this.configError = (error as Error).message;
		}
	}

	/** Re-read the configuration without remounting the current page */
	async reloadConfig() {
		if (this.ref) this.applyConfig(await this.readConfig(this.backend, this.ref));
	}

	item(name: string) {
		return this.schema?.content.find((c) => c.name === name) ?? null;
	}

	close() {
		this.generation++;
		forgetImages();
		this.ref = null;
		this.info = null;
		this.schema = null;
		this.configFile = null;
		this.configError = null;
		this.branches = [];
		this.status = 'closed';
		this.error = null;
	}
}

export const session = new Session();
