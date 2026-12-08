<script lang="ts">
	import { isSafeImageUrl, resolveImage } from '$lib/preview';

	/** `value` is what content stores (public path or URL); `path` is a repo path */
	let {
		value = '',
		path,
		alt,
		class: className = ''
	}: { value?: string; path?: string; alt: string; class?: string } = $props();

	let src = $state<string | null>(null);
	let failed = $state(false);

	$effect(() => {
		const wanted = path ?? value;
		let current = true;
		src = null;
		failed = false;
		const url = path ? resolveImage(path, true) : isSafeImageUrl(wanted) ? Promise.resolve(wanted) : resolveImage(wanted);
		url.then(
			(u) => {
				if (!current) return;
				if (u) src = u;
				else failed = true;
			},
			() => current && (failed = true)
		);
		return () => {
			current = false;
		};
	});
</script>

{#if src}
	<img {src} {alt} class={className} loading="lazy" onerror={() => (failed = true)} />
{:else if failed}
	<span class="mt-1 block text-xs text-fd-muted-foreground">No preview</span>
{:else}
	<span class="block h-10 animate-pulse rounded-lg bg-fd-muted"></span>
{/if}
