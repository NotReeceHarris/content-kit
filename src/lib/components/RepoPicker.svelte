<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '$lib/auth.svelte';
	import type { RepoList } from '$lib/github/backend';
	import { session } from '$lib/session.svelte';
	import { discardChanges } from '$lib/ui.svelte';

	let { onopen }: { onopen?: () => void } = $props();

	let value = $state('');
	let list = $state.raw<RepoList | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	const backend = session.backend;
	/** Set for a GitHub App sign-in: the only repositories it can save to */
	const choices = $derived(list?.installed ? list.names : null);

	async function load() {
		try {
			const next = await backend.listRepos();
			if (next.installed && !next.names.includes(value)) {
				const open = session.ref ? `${session.ref.owner}/${session.ref.name}` : '';
				value = next.names.includes(open) ? open : (next.names[0] ?? '');
			}
			list = next;
		} catch {
			// keep what we have; with nothing, a name can still be typed
		}
		loading = false;
	}
	load();

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const match = /^(?:https:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(value.trim());
		if (!match) {
			error = 'Enter a repository as owner/name.';
			return;
		}
		if (!(await discardChanges())) return;
		onopen?.();
		await goto(resolve('/'));
		await session.open(match[1], match[2]);
	}
</script>

<!-- the app is installed in another tab: pick up the change on the way back -->
<svelte:window onfocus={() => list?.installed && load()} />

{#if loading}
	<p class="text-center text-sm text-fd-muted-foreground">Loading repositories…</p>
{:else if choices && !choices.length}
	<p class="mb-3 text-center text-sm">The app isn't installed on any repository yet.</p>
	{#if auth.installUrl}
		<a class="btn btn-primary w-full" href={auth.installUrl} target="_blank" rel="noreferrer">Install the app</a>
	{/if}
{:else}
	<form onsubmit={submit}>
		<label class="mb-1 block text-sm font-medium" for="ck-repo">Repository</label>
		{#if choices}
			<select id="ck-repo" bind:value class="input mb-2 font-mono">
				{#each choices as repo (repo)}
					<option value={repo}>{repo}</option>
				{/each}
			</select>
		{:else}
			<input id="ck-repo" bind:value list="ck-repos" placeholder="owner/name" autocomplete="off" class="input mb-2 font-mono" />
			<datalist id="ck-repos">
				{#each list?.names ?? [] as repo (repo)}
					<option value={repo}></option>
				{/each}
			</datalist>
		{/if}
		{#if error}
			<p class="mb-2 text-sm text-red-500">{error}</p>
		{/if}
		<button type="submit" class="btn btn-primary w-full" disabled={!value.trim()}>Open</button>
		{#if choices && auth.installUrl}
			<p class="mt-3 text-center text-xs text-fd-muted-foreground">
				<a class="text-fd-link hover:underline" href={auth.installUrl} target="_blank" rel="noreferrer">Add or remove repositories</a>
			</p>
		{/if}
	</form>
{/if}
