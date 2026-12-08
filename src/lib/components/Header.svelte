<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { auth } from '$lib/auth.svelte';
	import { config } from '$lib/config';
	import { session } from '$lib/session.svelte';
	import { discardChanges, toggleTheme } from '$lib/ui.svelte';
	import Modal from './Modal.svelte';
	import RepoPicker from './RepoPicker.svelte';

	let switching = $state(false);

	async function changeBranch(select: HTMLSelectElement) {
		const { owner, name, branch } = session.ref!;
		const next = select.value;
		if (!(await discardChanges())) {
			select.value = branch;
			return;
		}
		await goto(resolve('/'));
		await session.open(owner, name, next);
	}

	async function signOut() {
		if (!(await discardChanges())) return;
		await goto(resolve('/'));
		session.close();
		auth.signOut();
	}
</script>

<header class="sticky top-0 z-40 border-b border-fd-border bg-fd-background/80 backdrop-blur-lg">
	<div class="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
		<a href={resolve('/')} class="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
			<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
				<path d="M5 3h9l5 5v13H5zM9 13h6M9 17h6" />
			</svg>
			<span class="hidden sm:inline">{config.site.name}</span>
		</a>

		{#if session.ref}
			<span class="hidden text-fd-border sm:inline">/</span>
			{#if config.allowRepoSwitch && auth.backend?.kind === 'github'}
				<button type="button" class="btn min-w-0" onclick={() => (switching = true)} title="Switch repository">
					<span class="truncate">{session.ref.owner}/{session.ref.name}</span>
				</button>
			{:else}
				<span class="min-w-0 truncate text-sm">{session.ref.owner}/{session.ref.name}</span>
			{/if}
			{#if session.branches.length > 1}
				<select class="input w-auto max-w-40 py-1" value={session.ref.branch} onchange={(e) => changeBranch(e.currentTarget)} aria-label="Branch">
					{#each session.branches.includes(session.ref.branch) ? session.branches : [session.ref.branch, ...session.branches] as branch (branch)}
						<option value={branch}>{branch}</option>
					{/each}
				</select>
			{/if}
		{/if}

		<div class="ml-auto flex shrink-0 items-center gap-2">
			{#if auth.backend?.kind === 'demo'}
				<span class="rounded-full border border-amber-500/50 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400">Demo</span>
			{/if}
			<button type="button" class="btn" onclick={toggleTheme} aria-label="Toggle theme">
				<span class="dark:hidden" aria-hidden="true">☀</span>
				<span class="hidden dark:inline" aria-hidden="true">☾</span>
			</button>
			{#if auth.viewer}
				{#if auth.viewer.avatarUrl}
					<img src={auth.viewer.avatarUrl} alt={auth.viewer.login} title={auth.viewer.login} class="hidden size-8 rounded-full border border-fd-border sm:block" />
				{/if}
				<button type="button" class="btn" onclick={signOut}>Sign out</button>
			{/if}
		</div>
	</div>
</header>

{#if switching}
	<Modal title="Open a repository" onclose={() => (switching = false)}>
		<RepoPicker onopen={() => (switching = false)} />
	</Modal>
{/if}
