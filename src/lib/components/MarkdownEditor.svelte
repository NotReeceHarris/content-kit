<script lang="ts">
	import { tick } from 'svelte';
	import { IMAGE_EXTENSIONS } from '$lib/content/paths';
	import { preparePreview } from '$lib/preview';
	import { session } from '$lib/session.svelte';
	import MediaPicker from './MediaPicker.svelte';

	let {
		value,
		onchange,
		id,
		disabled = false
	}: { value: string; onchange: (v: string) => void; id?: string; disabled?: boolean } = $props();

	let tab = $state<'write' | 'preview'>('write');
	let html = $state('');
	let loading = $state(false);
	let picking = $state(false);
	let area = $state<HTMLTextAreaElement>();

	async function showPreview() {
		tab = 'preview';
		loading = true;
		try {
			html = value.trim()
				? await preparePreview(await session.backend.renderMarkdown(session.ref!, value))
				: '<p>Nothing to preview.</p>';
		} catch {
			html = '<p>Preview failed.</p>';
		} finally {
			loading = false;
		}
	}

	/** Replace the selection with before + selection + after and keep it selected */
	async function wrap(before: string, after = '', placeholder = '') {
		if (!area) return;
		const { selectionStart: start, selectionEnd: end, value: current } = area;
		const inner = current.slice(start, end) || placeholder;
		onchange(current.slice(0, start) + before + inner + after + current.slice(end));
		await tick();
		area.focus();
		area.setSelectionRange(start + before.length, start + before.length + inner.length);
	}

	/** Prefix every selected line */
	async function prefix(marker: string) {
		if (!area) return;
		const { selectionStart, selectionEnd, value: current } = area;
		const start = current.lastIndexOf('\n', selectionStart - 1) + 1;
		const lines = current.slice(start, selectionEnd).split('\n');
		onchange(current.slice(0, start) + lines.map((l) => marker + l).join('\n') + current.slice(selectionEnd));
		await tick();
		area.focus();
	}

	const tools = [
		{ label: 'B', title: 'Bold', run: () => wrap('**', '**', 'bold') },
		{ label: 'I', title: 'Italic', run: () => wrap('*', '*', 'italic') },
		{ label: 'H', title: 'Heading', run: () => prefix('## ') },
		{ label: 'Link', title: 'Link', run: () => wrap('[', '](https://)', 'text') },
		{ label: 'List', title: 'Bulleted list', run: () => prefix('- ') },
		{ label: 'Quote', title: 'Quote', run: () => prefix('> ') },
		{ label: 'Code', title: 'Code', run: () => wrap('`', '`', 'code') }
	];
</script>

<div class="card overflow-hidden">
	<div class="flex flex-wrap items-center gap-1 border-b border-fd-border bg-fd-muted/50 p-1.5">
		<button type="button" class="btn btn-sm {tab === 'write' ? 'bg-fd-accent' : ''}" onclick={() => (tab = 'write')}>Write</button>
		<button type="button" class="btn btn-sm {tab === 'preview' ? 'bg-fd-accent' : ''}" onclick={showPreview}>Preview</button>
		{#if tab === 'write' && !disabled}
			<span class="mx-1 h-4 w-px bg-fd-border"></span>
			{#each tools as tool (tool.title)}
				<button type="button" class="btn btn-sm border-transparent bg-transparent" title={tool.title} aria-label={tool.title} onclick={tool.run}>{tool.label}</button>
			{/each}
			{#if session.schema?.media.length}
				<button type="button" class="btn btn-sm border-transparent bg-transparent" onclick={() => (picking = true)}>Image</button>
			{/if}
		{/if}
	</div>

	{#if tab === 'write'}
		<textarea
			bind:this={area}
			{id}
			{disabled}
			{value}
			oninput={(e) => onchange(e.currentTarget.value)}
			rows="18"
			placeholder="Write in Markdown…"
			class="block w-full resize-y bg-transparent p-3 font-mono text-[13px] leading-6 outline-none"></textarea>
	{:else}
		<div class="markdown min-h-40 p-4">
			{#if loading}
				<p class="text-sm text-fd-muted-foreground">Rendering…</p>
			{:else}
				<!-- sanitised by GitHub's Markdown API (or escaped by the demo renderer) -->
				{@html html}
			{/if}
		</div>
	{/if}
</div>

{#if picking && session.schema?.media[0]}
	<MediaPicker
		source={session.schema.media[0]}
		extensions={IMAGE_EXTENSIONS}
		onpick={(path) => {
			picking = false;
			wrap('![', `](${path})`, 'description');
		}}
		onclose={() => (picking = false)}
	/>
{/if}
