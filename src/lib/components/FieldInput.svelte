<script lang="ts">
	// A labelled field: handles lists, everything else goes to FieldControl
	import type { Field } from '$lib/content/schema';
	import { defaultItem } from '$lib/content/values';
	import FieldControl from './FieldControl.svelte';
	import RawYaml from './RawYaml.svelte';

	let {
		field,
		value,
		onchange,
		path,
		errors,
		disabled = false
	}: {
		field: Field;
		value: unknown;
		onchange: (v: unknown) => void;
		path: string;
		errors: Record<string, string>;
		disabled?: boolean;
	} = $props();

	const uid = $props.id();
	const locked = $derived(disabled || field.readonly);
	const multiple = $derived(
		['image', 'file'].includes(field.type) && Boolean(field.options.multiple)
	);
	// `select` with multiple draws its own list as checkboxes
	const isList = $derived(Boolean(field.list) || multiple);
	const items = $derived(Array.isArray(value) ? value : []);
	const wrongShape = $derived(isList && value != null && !Array.isArray(value));
	const maxLength = $derived(
		(field.type === 'string' || field.type === 'text') && typeof field.options.maxlength === 'number'
			? field.options.maxlength
			: null
	);

	// stable keys so removing or moving an item moves its editor state with it
	let nextKey = 0;
	const keys: number[] = [];
	const rows = $derived.by(() => {
		while (keys.length < items.length) keys.push(nextKey++);
		keys.length = items.length;
		return items.map((item, i) => ({ item, key: keys[i] }));
	});

	function replace(i: number, next: unknown) {
		onchange(items.map((item, j) => (j === i ? next : item)));
	}
	function remove(i: number) {
		keys.splice(i, 1);
		onchange(items.filter((_, j) => j !== i));
	}
	function move(i: number, by: -1 | 1) {
		const next = [...items];
		[next[i], next[i + by]] = [next[i + by], next[i]];
		[keys[i], keys[i + by]] = [keys[i + by], keys[i]];
		onchange(next);
	}
	function add() {
		onchange([...items, defaultItem({ ...field, default: undefined }) ?? '']);
	}
	const atMax = $derived(
		Boolean(field.list && field.list.max !== undefined && items.length >= field.list.max)
	);
</script>

<div>
	{#if field.label}
		<label class="mb-1 block text-sm font-medium" for={uid}>
			{field.label}
			{#if field.required}<span class="text-red-500" aria-hidden="true">*</span>{/if}
		</label>
	{/if}
	{#if field.description}
		<p class="mb-1.5 text-xs text-fd-muted-foreground">{field.description}</p>
	{/if}

	{#if wrongShape}
		<p class="mb-1 text-xs text-fd-muted-foreground">Expected a list, so it's shown as YAML.</p>
		<RawYaml id={uid} {value} {onchange} disabled={locked} />
	{:else if isList}
		<div class="space-y-2">
			{#each rows as row, i (row.key)}
				<div class="flex items-start gap-2">
					<div class="min-w-0 flex-1">
						<FieldControl
							{field}
							id={i === 0 ? uid : `${uid}-${row.key}`}
							value={row.item}
							onchange={(v) => replace(i, v)}
							path="{path}.{i}"
							{errors}
							disabled={locked}
						/>
						{#if errors[`${path}.${i}`]}
							<p class="mt-1 text-xs text-red-500">{errors[`${path}.${i}`]}</p>
						{/if}
					</div>
					{#if !locked}
						<div class="flex shrink-0 gap-1 pt-1">
							<button type="button" class="btn btn-sm" disabled={i === 0} onclick={() => move(i, -1)} aria-label="Move item {i + 1} up">↑</button>
							<button type="button" class="btn btn-sm" disabled={i === items.length - 1} onclick={() => move(i, 1)} aria-label="Move item {i + 1} down">↓</button>
							<button type="button" class="btn btn-sm btn-danger" onclick={() => remove(i)} aria-label="Remove item {i + 1}">✕</button>
						</div>
					{/if}
				</div>
			{/each}
			{#if !locked && !atMax}
				<button type="button" class="btn btn-sm" onclick={add}>+ Add item</button>
			{/if}
		</div>
	{:else}
		<FieldControl {field} id={uid} {value} {onchange} {path} {errors} disabled={locked} />
		{#if maxLength !== null}
			{@const length = typeof value === 'string' ? [...value].length : 0}
			<p class="mt-1 text-right text-xs {length > maxLength ? 'text-red-500' : 'text-fd-muted-foreground'}">
				{length} / {maxLength}
			</p>
		{/if}
	{/if}

	{#if errors[path]}
		<p class="mt-1 text-xs text-red-500">{errors[path]}</p>
	{/if}
</div>
