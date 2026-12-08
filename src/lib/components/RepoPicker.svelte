<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth } from '$lib/auth.svelte';
	import { session } from '$lib/session.svelte';
	import { discardChanges } from '$lib/ui.svelte';

	let { onopen }: { onopen?: () => void } = $props();

	let value = $state('');
	let repos = $state.raw<string[]>([]);
	let listed = $state(false);
	let error = $state<string | null>(null);
	const github = session.backend.kind === 'github';

	// suggestions only — any "owner/name" can be typed
	session.backend.listRepos().then(
		(list) => {
			repos = list;
			listed = true;
		},
		() => {}
	);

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

<form onsubmit={submit}>
	<label class="mb-1 block text-sm font-medium" for="ck-repo">Repository</label>
	<input id="ck-repo" bind:value list="ck-repos" placeholder="owner/name" autocomplete="off" class="input mb-2 font-mono" />
	<datalist id="ck-repos">
		{#each repos as repo (repo)}
			<option value={repo}></option>
		{/each}
	</datalist>
	{#if error}
		<p class="mb-2 text-sm text-red-500">{error}</p>
	{/if}
	<button type="submit" class="btn btn-primary w-full" disabled={!value.trim()}>Open</button>
	{#if github && auth.installUrl}
		<p class="mt-3 text-center text-xs text-fd-muted-foreground">
			{#if listed && !repos.length}The app isn't installed on any repository yet.{/if}
			<a class="text-fd-link hover:underline" href={auth.installUrl} target="_blank" rel="noreferrer">Choose which repositories it can access</a>
		</p>
	{/if}
</form>
