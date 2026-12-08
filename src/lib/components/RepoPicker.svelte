<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { session } from '$lib/session.svelte';
	import { discardChanges } from '$lib/ui.svelte';

	let { onopen }: { onopen?: () => void } = $props();

	let value = $state('');
	let repos = $state.raw<string[]>([]);
	let error = $state<string | null>(null);

	// suggestions only — any "owner/name" can be typed
	session.backend.listRepos().then(
		(list) => (repos = list),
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
</form>
