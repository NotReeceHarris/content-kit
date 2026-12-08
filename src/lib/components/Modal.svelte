<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		onclose,
		wide = false,
		children
	}: { title: string; onclose: () => void; wide?: boolean; children: Snippet } = $props();

	// the native dialog gives focus trapping, Escape and a backdrop
	function modal(node: HTMLDialogElement) {
		node.showModal();
		return () => node.close();
	}
</script>

<dialog
	{@attach modal}
	aria-label={title}
	oncancel={(e) => {
		e.preventDefault();
		onclose();
	}}
	onclick={(e) => e.target === e.currentTarget && onclose()}
	class="m-auto w-[calc(100%-2rem)] rounded-2xl border border-fd-border bg-fd-card p-0 text-fd-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm {wide ? 'max-w-3xl' : 'max-w-md'}"
>
	<div class="max-h-[80vh] overflow-y-auto p-5">
		<div class="mb-3 flex items-start justify-between gap-3">
			<h2 class="text-lg font-semibold break-all">{title}</h2>
			<button type="button" class="btn btn-sm" onclick={onclose} aria-label="Close">✕</button>
		</div>
		{@render children()}
	</div>
</dialog>
