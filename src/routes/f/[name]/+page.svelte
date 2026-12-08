<script lang="ts">
	import { page } from '$app/state';
	import EntryEditor from '$lib/components/EntryEditor.svelte';
	import { session } from '$lib/session.svelte';

	const item = $derived(session.item(page.params.name ?? ''));
</script>

{#if item?.type === 'file'}
	{#key item.name}
		<EntryEditor {item} />
	{/key}
{:else}
	<p class="empty">There's no file with that name.</p>
{/if}
