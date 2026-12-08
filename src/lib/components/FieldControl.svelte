<script lang="ts">
	// The widget for a single value
	import { untrack } from 'svelte';
	import { IMAGE_EXTENSIONS, isImage } from '$lib/content/paths';
	import type { Field } from '$lib/content/schema';
	import { dateFormat, formatDate, parseDate } from '$lib/content/values';
	import { session } from '$lib/session.svelte';
	import { isPlainObject } from '$lib/utils';
	import FieldInput from './FieldInput.svelte';
	import MarkdownEditor from './MarkdownEditor.svelte';
	import MediaPicker from './MediaPicker.svelte';
	import RawYaml from './RawYaml.svelte';
	import RepoImage from './RepoImage.svelte';

	let {
		field,
		value,
		onchange,
		id,
		path,
		errors,
		disabled = false
	}: {
		field: Field;
		value: unknown;
		onchange: (v: unknown) => void;
		id: string;
		path: string;
		errors: Record<string, string>;
		disabled?: boolean;
	} = $props();

	const text = $derived(value === undefined || value === null ? '' : String(value));
	const inputValue = (e: Event) => (e.currentTarget as HTMLInputElement).value;
	const setText = (e: Event) => onchange(inputValue(e));

	// A value the widget can't represent is edited as YAML rather than coerced
	const mismatch = $derived.by(() => {
		if (value === undefined || value === null) return false;
		if (field.type === 'object') return !isPlainObject(value);
		if (field.type === 'select' && field.options.multiple) return !Array.isArray(value);
		return typeof value === 'object' && !(value instanceof Date);
	});

	// ── date ────────────────────────────────────────────────────────────────
	const format = $derived(dateFormat(field));
	const hasTime = $derived(/HH|mm/.test(format));
	const nativeFormat = $derived(
		hasTime ? (format.includes('ss') ? "yyyy-MM-dd'T'HH:mm:ss" : "yyyy-MM-dd'T'HH:mm") : 'yyyy-MM-dd'
	);
	// decided once: a value in some other format stays a text box
	const freeDate = untrack(
		() => field.type === 'date' && !!value && !parseDate(String(value), dateFormat(field))
	);
	const nativeDate = $derived.by(() => {
		const date = text ? parseDate(text, format) : null;
		return date ? formatDate(date, nativeFormat) : '';
	});
	function setDate(e: Event) {
		const date = parseDate(inputValue(e), nativeFormat);
		onchange(date ? formatDate(date, format) : undefined);
	}

	// ── select ──────────────────────────────────────────────────────────────
	const choices = $derived.by(() => {
		const raw = Array.isArray(field.options.values) ? field.options.values : [];
		const list = raw.map((c: unknown) =>
			isPlainObject(c)
				? { value: c.value ?? c.name, label: String(c.label ?? c.name ?? c.value) }
				: { value: c, label: String(c) }
		);
		// never silently drop a stored value the config no longer offers
		const current = field.options.multiple && Array.isArray(value) ? value : [value];
		for (const v of current) {
			if (v !== undefined && v !== null && v !== '' && !list.some((c) => c.value === v)) {
				list.push({ value: v, label: `${String(v)} (not in list)` });
			}
		}
		return list;
	});
	const selected = $derived(Array.isArray(value) ? value : []);
	function toggle(choice: unknown, on: boolean) {
		onchange(on ? [...selected, choice] : selected.filter((v) => v !== choice));
	}

	// ── image / file ────────────────────────────────────────────────────────
	const source = $derived.by(() => {
		const sources = session.schema?.media ?? [];
		if (field.options.media === false) return null;
		return sources.find((s) => s.name === field.options.media) ?? sources[0] ?? null;
	});
	const extensions = $derived(
		Array.isArray(field.options.extensions)
			? (field.options.extensions as string[])
			: field.type === 'image'
				? IMAGE_EXTENSIONS
				: undefined
	);
	let picking = $state(false);
</script>

{#if mismatch}
	<RawYaml {id} {value} {onchange} {disabled} />
{:else if field.type === 'object'}
	<div class="space-y-4 rounded-xl border border-fd-border p-3">
		{#each field.fields.filter((f) => !f.hidden) as child (child.name)}
			{@const object = isPlainObject(value) ? value : {}}
			<FieldInput
				field={child}
				value={object[child.name]}
				onchange={(v) => onchange({ ...object, [child.name]: v })}
				path="{path}.{child.name}"
				{errors}
				{disabled}
			/>
		{/each}
	</div>
{:else if field.type === 'rich-text'}
	<MarkdownEditor {id} value={text} {onchange} {disabled} />
{:else if field.type === 'text' || field.type === 'code'}
	<textarea
		{id}
		{disabled}
		value={text}
		oninput={setText}
		rows={field.type === 'code' ? 10 : 3}
		spellcheck={field.type === 'text'}
		class="input {field.type === 'code' ? 'font-mono text-[13px]' : ''}"></textarea>
{:else if field.type === 'boolean'}
	<input
		{id}
		{disabled}
		type="checkbox"
		role="switch"
		checked={value === true || value === 'true'}
		onchange={(e) => onchange(e.currentTarget.checked)}
		class="size-4 accent-fd-primary"
	/>
{:else if field.type === 'number'}
	<input
		{id}
		{disabled}
		type="number"
		step="any"
		value={text}
		oninput={(e) => onchange(inputValue(e) === '' ? undefined : Number(inputValue(e)))}
		class="input max-w-48"
	/>
{:else if field.type === 'date' && !freeDate}
	<input
		{id}
		{disabled}
		type={hasTime ? 'datetime-local' : 'date'}
		step={format.includes('ss') ? 1 : undefined}
		value={nativeDate}
		oninput={setDate}
		class="input max-w-64"
	/>
{:else if field.type === 'select' && field.options.multiple}
	<div class="flex flex-wrap gap-x-4 gap-y-1">
		{#each choices as choice, i (i)}
			<label class="flex items-center gap-1.5 text-sm">
				<input
					type="checkbox"
					{disabled}
					checked={selected.includes(choice.value)}
					onchange={(e) => toggle(choice.value, e.currentTarget.checked)}
					class="accent-fd-primary"
				/>
				{choice.label}
			</label>
		{/each}
	</div>
{:else if field.type === 'select'}
	<select
		{id}
		{disabled}
		class="input max-w-64"
		value={String(choices.findIndex((c) => c.value === value))}
		onchange={(e) => onchange(choices[Number(e.currentTarget.value)]?.value)}
	>
		<option value="-1">—</option>
		{#each choices as choice, i (i)}
			<option value={String(i)}>{choice.label}</option>
		{/each}
	</select>
{:else if field.type === 'image' || field.type === 'file'}
	<div class="flex gap-2">
		<input {id} {disabled} value={text} oninput={setText} class="input" placeholder="Path or URL" />
		{#if source && !disabled}
			<button type="button" class="btn" onclick={() => (picking = true)}>Choose</button>
		{/if}
		{#if text && !disabled}
			<button type="button" class="btn" onclick={() => onchange(undefined)}>Clear</button>
		{/if}
	</div>
	{#if text && isImage(text.split(/[?#]/)[0])}
		<RepoImage value={text} alt="" class="mt-2 max-h-40 rounded-lg border border-fd-border" />
	{/if}
	{#if picking && source}
		<MediaPicker
			{source}
			{extensions}
			folder={typeof field.options.path === 'string' ? field.options.path : undefined}
			onpick={(picked) => {
				onchange(picked);
				picking = false;
			}}
			onclose={() => (picking = false)}
		/>
	{/if}
{:else if field.type === 'uuid'}
	<div class="flex gap-2">
		<input {id} value={text} readonly class="input font-mono text-[13px]" />
		{#if !disabled}
			<button type="button" class="btn" onclick={() => onchange(crypto.randomUUID())}>
				Regenerate
			</button>
		{/if}
	</div>
{:else if field.type === 'block'}
	<RawYaml {id} {value} {onchange} {disabled} />
{:else}
	<input {id} {disabled} value={text} oninput={setText} class="input" />
{/if}
