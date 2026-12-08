<script lang="ts">
	import { resolve } from '$app/paths';
	import { config } from '$lib/config';
	import { session } from '$lib/session.svelte';

	const items = $derived(session.schema?.content ?? []);
</script>

<h1 class="text-2xl font-bold tracking-tight">{session.ref?.name}</h1>
<p class="mb-5 text-sm text-fd-muted-foreground">
	Branch <span class="font-mono">{session.ref?.branch}</span>
	{session.info?.private ? '· private' : '· public'}
</p>

{#if !session.info?.canPush}
	<p class="notice notice-warning mb-4">You don't have write access to this repository, so everything is read only.</p>
{/if}

{#if session.configError}
	<div class="notice notice-error">
		<p class="mb-2">{config.configPath} has a problem: {session.configError}</p>
		<a href={resolve('/config')} class="btn">Fix configuration</a>
	</div>
{:else if !session.configFile}
	<div class="empty">
		<p class="mb-1 font-medium text-fd-foreground">No {config.configPath} in this repository</p>
		<p class="mb-4">That file describes what can be edited. Start from a template.</p>
		<a href={resolve('/config')} class="btn btn-primary">Set up content</a>
	</div>
{:else if !items.length}
	<p class="empty">The configuration doesn't define any content yet.</p>
{:else}
	<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
		{#each items as item (item.name)}
			<li>
				<a
					href={item.type === 'collection' ? resolve('/c/[name]', { name: item.name }) : resolve('/f/[name]', { name: item.name })}
					class="card block h-full p-4 transition-colors hover:bg-fd-accent"
				>
					<span class="block font-medium">{item.label}</span>
					<span class="block text-xs text-fd-muted-foreground">{item.type === 'collection' ? 'Collection' : 'Single file'}</span>
					<span class="mt-2 block font-mono text-xs break-all text-fd-muted-foreground">{item.path}</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}
