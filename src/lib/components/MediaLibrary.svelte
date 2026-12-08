<script lang="ts">
	import { untrack } from 'svelte';
	import { isImage, safeUploadName, toPublicPath } from '$lib/content/paths';
	import type { MediaSource } from '$lib/content/schema';
	import type { DirEntry } from '$lib/github/backend';
	import { forgetImages } from '$lib/images';
	import { session } from '$lib/session.svelte';
	import { confirmAction, showError, toast } from '$lib/ui.svelte';
	import { extname, isSafePath } from '$lib/utils';
	import RepoImage from './RepoImage.svelte';

	const MAX_BYTES = 10 * 1024 * 1024;

	let {
		source,
		extensions,
		folder,
		onpick
	}: {
		source: MediaSource;
		extensions?: string[];
		/** Folder to open first, relative to the repository root */
		folder?: string;
		/** Picker mode: called with the public path to write into content */
		onpick?: (publicPath: string) => void;
	} = $props();

	let dir = $state(
		untrack(() => {
			const wanted = folder?.replace(/^\/+|\/+$/g, '');
			const inside = wanted && isSafePath(wanted) && wanted.startsWith(`${source.input}/`);
			return inside ? wanted : source.input;
		})
	);
	let entries = $state.raw<DirEntry[]>([]);
	let loading = $state(true);
	let busy = $state(false);
	let dragging = $state(false);
	let error = $state<string | null>(null);

	// the field's restriction and the media folder's restriction both apply
	const allowed = (name: string) =>
		(!extensions || extensions.includes(extname(name))) &&
		(!source.extensions || source.extensions.includes(extname(name)));
	// limits the file chooser to the same set
	const accept = $derived(
		(extensions ?? source.extensions)
			?.filter((e) => allowed(`x.${e}`))
			.map((e) => `.${e}`)
			.join(',')
	);
	const folders = $derived(entries.filter((e) => e.type === 'dir'));
	const files = $derived(entries.filter((e) => e.type === 'file' && allowed(e.name)));

	let request = 0;
	async function load(path: string) {
		const id = ++request;
		loading = true;
		error = null;
		try {
			const result = await session.backend.listDir(session.ref!, path);
			if (id === request) entries = result;
		} catch (err) {
			if (id === request) error = (err as Error).message;
		}
		if (id === request) loading = false;
	}
	$effect(() => {
		const path = dir;
		untrack(() => load(path));
	});

	async function upload(list: FileList | null) {
		if (!list?.length || busy) return;
		busy = true;
		try {
			const taken = new Set(entries.map((e) => e.name));
			const additions = [];
			for (const file of list) {
				if (file.size > MAX_BYTES) throw new Error(`${file.name} is over 10 MB.`);
				const name = safeUploadName(file.name, taken);
				if (!allowed(name)) throw new Error(`${file.name}: this file type isn't allowed here.`);
				taken.add(name);
				additions.push({ path: `${dir}/${name}`, content: new Uint8Array(await file.arrayBuffer()) });
			}
			const result = await session.backend.commit(session.ref!, {
				message: additions.length === 1 ? `Upload ${additions[0].path}` : `Upload ${additions.length} files to ${dir}`,
				additions,
				expect: Object.fromEntries(additions.map((a) => [a.path, null]))
			});
			forgetImages(session.ref!, additions.map((a) => a.path));
			toast(`Uploaded ${additions.length === 1 ? '1 file' : `${additions.length} files`}.`, 'ok', result.url);
			await load(dir);
		} catch (err) {
			showError(err);
		} finally {
			busy = false;
		}
	}

	async function remove(entry: DirEntry) {
		const ok = await confirmAction({
			title: `Delete ${entry.name}?`,
			message: 'Content that links to it will show a broken image. Git history keeps a copy.',
			confirmLabel: 'Delete',
			danger: true
		});
		if (!ok) return;
		try {
			const result = await session.backend.commit(session.ref!, {
				message: `Delete ${entry.path}`,
				deletions: [entry.path],
				expect: { [entry.path]: entry.sha }
			});
			forgetImages(session.ref!, [entry.path]);
			toast(`Deleted ${entry.name}.`, 'ok', result.url);
		} catch (err) {
			showError(err);
		}
		await load(dir);
	}

	async function copy(entry: DirEntry) {
		try {
			await navigator.clipboard.writeText(toPublicPath(source, entry.path));
			toast('Path copied.');
		} catch (err) {
			showError(err);
		}
	}
</script>

<div
	role="region"
	aria-label="Media files"
	ondragover={(e) => {
		e.preventDefault();
		dragging = true;
	}}
	ondragleave={() => (dragging = false)}
	ondrop={(e) => {
		e.preventDefault();
		dragging = false;
		upload(e.dataTransfer?.files ?? null);
	}}
	class="rounded-xl {dragging ? 'outline-2 outline-fd-ring outline-dashed' : ''}"
>
	<div class="mb-3 flex flex-wrap items-center gap-2">
		<span class="font-mono text-xs break-all text-fd-muted-foreground">{dir}</span>
		{#if dir !== source.input}
			<button type="button" class="btn btn-sm" onclick={() => (dir = dir.slice(0, dir.lastIndexOf('/')))}>↑ Up</button>
		{/if}
		<label class="btn btn-primary ml-auto cursor-pointer {busy ? 'pointer-events-none opacity-50' : ''}">
			{busy ? 'Uploading…' : 'Upload'}
			<input
				type="file"
				multiple
				class="sr-only"
				{accept}
				onchange={(e) => {
					upload(e.currentTarget.files);
					e.currentTarget.value = '';
				}}
			/>
		</label>
	</div>

	{#if error}
		<p class="notice notice-error">{error}</p>
	{:else if loading}
		<p class="empty">Loading…</p>
	{:else if !folders.length && !files.length}
		<p class="empty">No files here yet. Upload some, or drop them onto this area.</p>
	{:else}
		<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
			{#each folders as entry (entry.path)}
				<li>
					<button type="button" class="card flex h-full min-h-28 w-full flex-col items-center justify-center gap-1 p-3 text-sm hover:bg-fd-accent" onclick={() => (dir = entry.path)}>
						<span class="text-2xl" aria-hidden="true">📁</span>
						<span class="break-all">{entry.name}</span>
					</button>
				</li>
			{/each}
			{#each files as entry (entry.path + entry.sha)}
				<li class="card flex flex-col overflow-hidden">
					<button
						type="button"
						class="flex h-28 items-center justify-center overflow-hidden bg-fd-muted/50"
						onclick={() => (onpick ? onpick(toPublicPath(source, entry.path)) : copy(entry))}
						aria-label="{onpick ? 'Use' : 'Copy path of'} {entry.name}"
					>
						{#if isImage(entry.name)}
							<RepoImage path={entry.path} alt={entry.name} class="h-full w-full object-contain" />
						{:else}
							<span class="font-mono text-sm text-fd-muted-foreground uppercase">{extname(entry.name) || 'file'}</span>
						{/if}
					</button>
					<div class="flex items-center gap-1 p-2">
						<span class="min-w-0 flex-1 truncate text-xs" title={entry.name}>{entry.name}</span>
						{#if !onpick}
							<button type="button" class="btn btn-sm" onclick={() => copy(entry)}>Copy</button>
							<button type="button" class="btn btn-sm btn-danger" onclick={() => remove(entry)} aria-label="Delete {entry.name}">✕</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
