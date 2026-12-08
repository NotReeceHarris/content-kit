<script lang="ts">
	import { page } from '$app/state';
	import EntryEditor from '$lib/components/EntryEditor.svelte';
	import { session } from '$lib/session.svelte';
	import { isSafePath } from '$lib/utils';

	const item = $derived(session.item(page.params.name ?? ''));
	// only files inside the collection can be opened through it
	const path = $derived.by(() => {
		const wanted = page.url.searchParams.get('path');
		return item && wanted && isSafePath(wanted) && wanted.startsWith(`${item.path}/`) ? wanted : null;
	});
</script>

{#if item?.type === 'collection' && path}
	{#key `${item.name}:${path}`}
		<EntryEditor {item} {path} />
	{/key}
{:else}
	<p class="empty">That entry doesn't exist.</p>
{/if}
