<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CollectionList from '$lib/components/CollectionList.svelte';
	import { session } from '$lib/session.svelte';
	import { isSafePath } from '$lib/utils';

	const item = $derived(session.item(page.params.name ?? ''));
	// ?dir= browses subfolders, never outside the collection
	const dir = $derived.by(() => {
		const wanted = page.url.searchParams.get('dir');
		return item && wanted && isSafePath(wanted) && wanted.startsWith(`${item.path}/`) ? wanted : item?.path;
	});
</script>

{#if item?.type === 'collection' && dir}
	{#key `${item.name}:${dir}`}
		<CollectionList {item} {dir} />
	{/key}
{:else}
	<p class="empty">There's no collection with that name. <a class="text-fd-link" href={resolve('/')}>Go back</a></p>
{/if}
