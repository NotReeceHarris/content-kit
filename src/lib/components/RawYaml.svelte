<script lang="ts">
	// Fallback editor for values the form has no widget for
	import { untrack } from 'svelte';
	import { parse, stringify } from 'yaml';
	import { ui } from '$lib/ui.svelte';
	import { deepEqual } from '$lib/utils';

	let {
		value,
		onchange,
		id,
		disabled = false
	}: { value: unknown; onchange: (v: unknown) => void; id?: string; disabled?: boolean } = $props();

	const toText = (v: unknown) => (v === undefined ? '' : stringify(v, { lineWidth: 0 }));
	const fromText = (t: string) => (t.trim() ? parse(t) : undefined);

	let text = $state(untrack(() => toText(value)));
	let error = $state<string | null>(null);

	// follow changes made outside this textarea (e.g. a reload)
	$effect(() => {
		const next = value;
		untrack(() => {
			try {
				if (!deepEqual(fromText(text), next)) text = toText(next);
			} catch {
				text = toText(next);
				error = null;
			}
		});
	});

	// while the text doesn't parse, saving is blocked
	$effect(() => {
		if (!error) return;
		untrack(() => ui.invalid++);
		return () => ui.invalid--;
	});

	function input(e: Event) {
		text = (e.currentTarget as HTMLTextAreaElement).value;
		try {
			onchange(fromText(text));
			error = null;
		} catch (err) {
			error = (err as Error).message.split('\n')[0];
		}
	}
</script>

<textarea
	{id}
	{disabled}
	value={text}
	oninput={input}
	rows={Math.min(12, text.split('\n').length + 1)}
	spellcheck="false"
	class="input font-mono text-[13px]"></textarea>
{#if error}
	<p class="mt-1 text-xs text-red-500">Invalid YAML: {error}</p>
{/if}
