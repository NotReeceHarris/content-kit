<script lang="ts">
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { parseEntry, type Values } from '$lib/content/entry';
	import type { ContentItem } from '$lib/content/schema';
	import { session } from '$lib/session.svelte';
	import { extname } from '$lib/utils';

	let { item, dir }: { item: ContentItem; dir: string } = $props();

	interface Row {
		name: string;
		path: string;
		values: Values;
	}

	let rows = $state.raw<Row[]>([]);
	let folders = $state.raw<{ name: string; path: string }[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let query = $state('');

	// default sort: the configured one, else by date when there is one, else filename
	let sort = $state(
		untrack(() => item.view.sort || (item.fields.some((f) => f.name === 'date') ? 'date' : ''))
	);
	let order = $state<'asc' | 'desc'>(untrack(() => item.view.order));

	const columns = $derived(
		item.view.fields.map((name) => ({
			name,
			label: item.fields.find((f) => f.name === name)?.label || name
		}))
	);

	async function load() {
		try {
			const entries = await session.backend.listDir(session.ref!, dir, { text: true });
			folders = item.subfolders ? entries.filter((e) => e.type === 'dir') : [];
			rows = entries
				.filter(
					(e) =>
						e.type === 'file' &&
						!item.exclude.includes(e.name) &&
						(!item.extensions.length || item.extensions.includes(extname(e.name)))
				)
				.map((e) => {
					const parsed = e.text === null ? null : parseEntry(e.text, item);
					return {
						name: e.name,
						path: e.path,
						values: parsed && parsed.format !== 'source' ? parsed.values : {}
					};
				});
		} catch (err) {
			error = (err as Error).message;
		}
		loading = false;
	}
	load();

	function display(value: unknown): string {
		if (value === undefined || value === null) return '';
		if (typeof value === 'boolean') return value ? 'Yes' : 'No';
		if (Array.isArray(value)) return value.map(display).join(', ');
		if (typeof value === 'object') return JSON.stringify(value);
		return String(value);
	}

	const cell = (row: Row, name: string) =>
		display(row.values[name]) || (name === item.view.primary ? row.name : '');

	const visible = $derived.by(() => {
		const needle = query.trim().toLowerCase();
		const matching = needle
			? rows.filter((r) =>
					[r.name, ...columns.map((c) => cell(r, c.name))].join(' ').toLowerCase().includes(needle)
				)
			: rows;
		const key = (r: Row) => (sort ? display(r.values[sort]) : r.name);
		const direction = order === 'asc' ? 1 : -1;
		return [...matching].sort(
			(a, b) => direction * (key(a).localeCompare(key(b), undefined, { numeric: true }) || a.name.localeCompare(b.name))
		);
	});

	function sortBy(name: string) {
		if (sort === name) order = order === 'asc' ? 'desc' : 'asc';
		else {
			sort = name;
			order = 'asc';
		}
	}

	const listUrl = (folder: string) =>
		`${resolve('/c/[name]', { name: item.name })}?dir=${encodeURIComponent(folder)}`;
	const editUrl = (path: string) =>
		`${resolve('/c/[name]/edit', { name: item.name })}?path=${encodeURIComponent(path)}`;
	const newUrl = $derived(
		`${resolve('/c/[name]/new', { name: item.name })}?dir=${encodeURIComponent(dir)}`
	);
</script>

<div class="mb-4 flex flex-wrap items-center gap-2">
	<div class="min-w-0 flex-1">
		<h1 class="text-2xl font-bold tracking-tight">{item.label}</h1>
		<p class="font-mono text-xs break-all text-fd-muted-foreground">{dir}</p>
	</div>
	<input type="search" bind:value={query} placeholder="Search…" aria-label="Search entries" class="input w-full sm:w-56" />
	{#if item.operations.create && session.info?.canPush}
		<a href={newUrl} class="btn btn-primary">New entry</a>
	{/if}
</div>

{#if dir !== item.path}
	<a href={listUrl(dir.slice(0, dir.lastIndexOf('/')))} class="btn btn-sm mb-3">↑ Up</a>
{/if}
{#if folders.length}
	<div class="mb-3 flex flex-wrap gap-2">
		{#each folders as folder (folder.path)}
			<a href={listUrl(folder.path)} class="btn">📁 {folder.name}</a>
		{/each}
	</div>
{/if}

{#if error}
	<p class="notice notice-error">{error}</p>
{:else if loading}
	<p class="empty">Loading…</p>
{:else if !visible.length}
	<p class="empty">{rows.length ? 'Nothing matches your search.' : 'No entries here yet.'}</p>
{:else}
	<div class="card overflow-x-auto">
		<table class="w-full text-left text-sm">
			<thead class="border-b border-fd-border bg-fd-muted/50 text-xs text-fd-muted-foreground">
				<tr>
					{#each columns as column (column.name)}
						<th class="px-4 py-2 font-medium" aria-sort={sort === column.name ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
							<button type="button" onclick={() => sortBy(column.name)}>
								{column.label}{sort === column.name ? (order === 'asc' ? ' ↑' : ' ↓') : ''}
							</button>
						</th>
					{/each}
					<th class="px-4 py-2 font-medium">File</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-fd-border">
				{#each visible as row (row.path)}
					<tr class="hover:bg-fd-accent/50">
						{#each columns as column, i (column.name)}
							<td class="max-w-72 truncate px-4 py-2.5">
								{#if i === 0}
									<a href={editUrl(row.path)} class="font-medium hover:underline">{cell(row, column.name) || row.name}</a>
								{:else}
									{cell(row, column.name)}
								{/if}
							</td>
						{/each}
						<td class="px-4 py-2.5 whitespace-nowrap">
							<a href={editUrl(row.path)} class="font-mono text-xs text-fd-muted-foreground hover:underline">{row.name}</a>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}
