<script lang="ts">
	import { page } from '$app/state';
	import EntryEditor from '$lib/components/EntryEditor.svelte';
	import { session } from '$lib/session.svelte';
	import { isSafePath } from '$lib/utils';

	const item = $derived(session.item(page.params.name ?? ''));
	const folder = $derived.by(() => {
		const wanted = page.url.searchParams.get('dir');
		return item && wanted && isSafePath(wanted) && wanted.startsWith(`${item.path}/`) ? wanted : (item?.path ?? '');
	});
</script>

{#if item?.type === 'collection' && item.operations.create}
	{#key `${item.name}:${folder}`}
		<EntryEditor {item} {folder} />
	{/key}
{:else}
	<p class="empty">New entries can't be created here.</p>
{/if}
