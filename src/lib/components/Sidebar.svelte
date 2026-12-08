<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ContentItem } from '$lib/content/schema';
	import { session } from '$lib/session.svelte';

	const href = (item: ContentItem) =>
		item.type === 'collection'
			? resolve('/c/[name]', { name: item.name })
			: resolve('/f/[name]', { name: item.name });

	const groups = $derived.by(() => {
		const map = new Map<string, ContentItem[]>();
		for (const item of session.schema?.content ?? []) {
			const key = item.group ?? 'Content';
			map.set(key, [...(map.get(key) ?? []), item]);
		}
		return [...map];
	});

	const isActive = (url: string) =>
		page.url.pathname === url || page.url.pathname.startsWith(`${url}/`);

	const linkClass = (url: string) =>
		`block rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors hover:bg-fd-accent ${
			isActive(url) ? 'bg-fd-accent font-medium' : 'text-fd-muted-foreground'
		}`;
</script>

<!-- a horizontal strip on small screens, a column from md up -->
<nav aria-label="Content" class="flex gap-1 overflow-x-auto md:block md:space-y-5">
	{#each groups as [label, items] (label)}
		<div class="flex gap-1 md:block">
			<p class="mb-1 hidden px-2.5 text-xs font-semibold tracking-wide text-fd-muted-foreground uppercase md:block">{label}</p>
			{#each items as item (item.name)}
				<a href={href(item)} class={linkClass(href(item))}>{item.label}</a>
			{/each}
		</div>
	{/each}
	<div class="flex gap-1 md:block">
		<p class="mb-1 hidden px-2.5 text-xs font-semibold tracking-wide text-fd-muted-foreground uppercase md:block">Repository</p>
		{#if session.schema?.media.length}
			<a href={resolve('/media')} class={linkClass(resolve('/media'))}>Media</a>
		{/if}
		<a href={resolve('/config')} class={linkClass(resolve('/config'))}>Configuration</a>
	</div>
</nav>
