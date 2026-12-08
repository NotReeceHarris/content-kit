<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onDestroy, untrack } from 'svelte';
	import { createEntry, parseEntry, serializeEntry, type ParsedEntry, type Values } from '$lib/content/entry';
	import { entryPath, renderFilename } from '$lib/content/paths';
	import type { ContentItem } from '$lib/content/schema';
	import { defaultValues, validate } from '$lib/content/values';
	import { ConflictError } from '$lib/github/backend';
	import { session } from '$lib/session.svelte';
	import { confirmAction, promptFor, showError, toast, ui } from '$lib/ui.svelte';
	import { basename, deepEqual, encodeUtf8, gitBlobSha, joinPath } from '$lib/utils';
	import FieldInput from './FieldInput.svelte';

	let {
		item,
		path = null,
		folder = ''
	}: {
		item: ContentItem;
		/** The file to edit; null creates a new collection entry in `folder` */
		path?: string | null;
		folder?: string;
	} = $props();

	// the parent re-keys this component, so these never change while mounted
	const filePath = untrack(() => (item.type === 'file' ? item.path : path));
	const openedAt = new Date();

	let loading = $state(true);
	let loadError = $state<string | null>(null);
	/** The file as last read or committed; null until it exists */
	let entry = $state.raw<ParsedEntry | null>(null);
	let sha = $state<string | null>(null);
	let values = $state.raw<Values>({});
	let blank = $state.raw<Values>({});
	let customName = $state<string | null>(null);
	let message = $state('');
	let errors = $state.raw<Record<string, string>>({});
	let saving = $state(false);
	/** Set when the file changed on the branch while being edited */
	let conflict = $state<'update' | 'create' | null>(null);

	const source = $derived((entry ? entry.format : item.format) === 'source');
	const dirty = $derived(!deepEqual(entry ? entry.values : blank, values));
	const suggestedName = $derived(renderFilename(item.filename, values, item.view.primary, openedAt));
	const filename = $derived(customName ?? suggestedName);
	const fields = $derived(item.fields.filter((f) => !f.hidden));
	/** Keys in the file that the form has no field for */
	const unknownKeys = $derived(
		entry && !source
			? Object.keys(entry.values).filter((k) => k !== 'body' && !item.fields.some((f) => f.name === k))
			: []
	);
	const title = $derived(
		item.type === 'file' ? item.label : filePath ? basename(filePath) : `New ${item.label} entry`
	);
	const listUrl = $derived(
		item.type === 'file' ? resolve('/') : resolve('/c/[name]', { name: item.name })
	);

	$effect(() => {
		ui.dirty = dirty;
	});
	onDestroy(() => (ui.dirty = false));

	async function load() {
		loading = true;
		loadError = null;
		conflict = null;
		errors = {};
		try {
			const file = filePath ? await session.backend.readFile(session.ref!, filePath) : null;
			if (file) {
				entry = parseEntry(file.text, item);
				sha = file.sha;
				values = entry.values;
			} else if (filePath && item.type === 'collection') {
				loadError = `${filePath} doesn't exist on this branch.`;
			} else {
				// a new entry, or a configured file that hasn't been created yet
				entry = null;
				sha = null;
				blank = item.format === 'source' ? { source: '' } : defaultValues(item.fields, openedAt);
				values = blank;
			}
		} catch (error) {
			loadError = (error as Error).message;
		}
		loading = false;
	}
	load();

	const editUrl = (target: string) =>
		`${resolve('/c/[name]/edit', { name: item.name })}?path=${encodeURIComponent(target)}`;

	async function save(overwrite = false) {
		if (saving || loading || loadError) return;
		if (ui.invalid) return toast('Fix the invalid YAML first.', 'error');
		errors = source ? {} : validate(item.fields, values);
		if (Object.keys(errors).length) return toast('Some fields need attention.', 'error');

		const target = filePath ?? entryPath(folder || item.path, filename);
		if (!target) return toast('That filename isn’t valid.', 'error');

		saving = true;
		const creating = !entry;
		try {
			const text = entry ? serializeEntry(entry, values) : createEntry(item, values);
			let base = sha;
			if (overwrite) {
				base = (await session.backend.readFile(session.ref!, target))?.sha ?? null;
			} else if (entry && text === entry.source) {
				values = entry.values;
				return toast('Nothing to commit.');
			}
			const bytes = encodeUtf8(text);
			const result = await session.backend.commit(session.ref!, {
				message: message.trim() || `${creating ? 'Create' : 'Update'} ${target}`,
				additions: [{ path: target, content: bytes }],
				expect: { [target]: base }
			});
			sha = await gitBlobSha(bytes);
			entry = parseEntry(text, item);
			values = entry.values;
			message = '';
			conflict = null;
			ui.dirty = false;
			toast(`${creating ? 'Created' : 'Saved'} ${basename(target)}.`, 'ok', result.url);
			if (creating && item.type === 'collection') await goto(editUrl(target), { replaceState: true });
		} catch (error) {
			if (error instanceof ConflictError) conflict = creating ? 'create' : 'update';
			else showError(error);
		} finally {
			saving = false;
		}
	}

	async function remove() {
		if (!filePath || !sha) return;
		const ok = await confirmAction({
			title: `Delete ${basename(filePath)}?`,
			message: 'This commits the deletion. Git history keeps a copy.',
			confirmLabel: 'Delete',
			danger: true
		});
		if (!ok) return;
		saving = true;
		try {
			const result = await session.backend.commit(session.ref!, {
				message: message.trim() || `Delete ${filePath}`,
				deletions: [filePath],
				expect: { [filePath]: sha }
			});
			ui.dirty = false;
			toast(`Deleted ${basename(filePath)}.`, 'ok', result.url);
			await goto(listUrl);
		} catch (error) {
			showError(error);
		} finally {
			saving = false;
		}
	}

	async function rename() {
		if (!filePath || !sha || !entry) return;
		if (dirty) return toast('Save or discard your changes before renaming.', 'error');
		const name = await promptFor({
			title: 'Rename file',
			message: `Path inside ${item.path}`,
			value: filePath.slice(item.path.length + 1),
			confirmLabel: 'Rename'
		});
		if (name === null) return;
		const target = entryPath(item.path, name);
		if (!target) return toast('That filename isn’t valid.', 'error');
		if (target === filePath) return;
		saving = true;
		try {
			const result = await session.backend.commit(session.ref!, {
				message: `Rename ${filePath} to ${target}`,
				additions: [{ path: target, content: encodeUtf8(entry.source) }],
				deletions: [filePath],
				expect: { [filePath]: sha, [target]: null }
			});
			toast(`Renamed to ${name}.`, 'ok', result.url);
			await goto(editUrl(target), { replaceState: true });
		} catch (error) {
			showError(error);
		} finally {
			saving = false;
		}
	}

	function shortcut(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
			e.preventDefault();
			save();
		}
	}
</script>

<svelte:window onkeydown={shortcut} />

<div class="mx-auto max-w-3xl">
	<div class="mb-4 flex flex-wrap items-center gap-2">
		<div class="min-w-0 flex-1">
			{#if item.type === 'collection'}
				<a href={listUrl} class="text-sm text-fd-muted-foreground hover:underline">← {item.label}</a>
			{/if}
			<h1 class="text-xl font-bold tracking-tight break-all">{title}</h1>
			{#if filePath}
				<p class="font-mono text-xs break-all text-fd-muted-foreground">{filePath}</p>
			{/if}
		</div>
		{#if !loading && entry && item.type === 'collection'}
			{#if item.operations.rename}
				<button type="button" class="btn" onclick={rename} disabled={saving}>Rename</button>
			{/if}
			{#if item.operations.delete}
				<button type="button" class="btn btn-danger" onclick={remove} disabled={saving}>Delete</button>
			{/if}
		{/if}
	</div>

	{#if loading}
		<p class="empty">Loading…</p>
	{:else if loadError}
		<p class="notice notice-error">{loadError}</p>
	{:else}
		{#if entry?.warning}
			<p class="notice notice-warning mb-4">{entry.warning}</p>
		{/if}
		{#if conflict === 'create'}
			<p class="notice notice-error mb-4" role="alert">A file with this name already exists. Choose another filename.</p>
		{:else if conflict === 'update'}
			<div class="notice notice-warning mb-4" role="alert">
				<p class="font-medium">This file changed on GitHub since you opened it.</p>
				<div class="mt-2 flex flex-wrap gap-2">
					<button type="button" class="btn btn-sm" onclick={load}>Load theirs (discard mine)</button>
					<button type="button" class="btn btn-sm btn-danger" onclick={() => save(true)}>Overwrite with mine</button>
				</div>
			</div>
		{/if}

		<form
			onsubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<fieldset disabled={saving || !session.info?.canPush} class="space-y-5">
				{#if source}
					<textarea
						value={String(values.source ?? '')}
						oninput={(e) => (values = { source: e.currentTarget.value })}
						rows="24"
						spellcheck="false"
						aria-label="File contents"
						class="input font-mono text-[13px] leading-6"></textarea>
				{:else}
					{#each fields as field (field.name)}
						<FieldInput
							{field}
							value={values[field.name]}
							onchange={(v) => (values = { ...values, [field.name]: v })}
							path={field.name}
							{errors}
						/>
					{/each}
				{/if}

				{#if unknownKeys.length}
					<p class="text-xs text-fd-muted-foreground">
						Kept as they are (no field configured): <span class="font-mono">{unknownKeys.join(', ')}</span>
					</p>
				{/if}

				{#if !entry && item.type === 'collection'}
					<div>
						<label class="mb-1 block text-sm font-medium" for="ck-filename">Filename</label>
						<input
							id="ck-filename"
							value={filename}
							oninput={(e) => (customName = e.currentTarget.value || null)}
							class="input font-mono text-[13px]"
						/>
						<p class="mt-1 font-mono text-xs break-all text-fd-muted-foreground">{joinPath(folder || item.path, filename)}</p>
					</div>
				{/if}

				<div class="card sticky bottom-3 flex flex-wrap items-center gap-2 p-3 shadow-lg">
					<input
						bind:value={message}
						placeholder="Commit message (optional)"
						aria-label="Commit message"
						class="input min-w-40 flex-1"
					/>
					<span class="text-xs text-fd-muted-foreground">
						{!session.info?.canPush ? 'Read only' : dirty ? 'Unsaved changes' : entry ? 'Up to date' : 'Not committed'}
					</span>
					<button type="submit" class="btn btn-primary" disabled={Boolean(entry) && !dirty}>
						{saving ? 'Committing…' : entry ? 'Commit changes' : 'Create'}
					</button>
				</div>
			</fieldset>
		</form>
	{/if}
</div>
