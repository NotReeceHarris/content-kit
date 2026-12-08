<script lang="ts">
	import MediaLibrary from '$lib/components/MediaLibrary.svelte';
	import { session } from '$lib/session.svelte';

	let selected = $state(0);
	const sources = $derived(session.schema?.media ?? []);
	const source = $derived(sources[selected] ?? sources[0]);
</script>

<h1 class="mb-4 text-2xl font-bold tracking-tight">Media</h1>

{#if sources.length > 1}
	<div class="mb-4 flex flex-wrap gap-2">
		{#each sources as option, i (option.name)}
			<button type="button" class="btn {source === option ? 'bg-fd-accent' : ''}" onclick={() => (selected = i)}>{option.label}</button>
		{/each}
	</div>
{/if}

{#if source}
	{#key source.name}
		<MediaLibrary {source} />
	{/key}
{:else}
	<p class="empty">No media folder is configured.</p>
{/if}
