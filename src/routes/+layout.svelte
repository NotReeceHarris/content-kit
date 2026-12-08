<script lang="ts">
	import './layout.css';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import favicon from '$lib/assets/favicon.svg';
	import { auth } from '$lib/auth.svelte';
	import Header from '$lib/components/Header.svelte';
	import Overlays from '$lib/components/Overlays.svelte';
	import RepoPicker from '$lib/components/RepoPicker.svelte';
	import SignIn from '$lib/components/SignIn.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import { config } from '$lib/config';
	import { session } from '$lib/session.svelte';
	import { discardChanges, ui } from '$lib/ui.svelte';

	let { children } = $props();

	const isCallback = $derived(page.route.id === '/auth/callback');
	const initial = $derived(auth.viewer ? session.initialRepo() : null);

	auth.init();

	// open the remembered or configured repository once signed in
	$effect(() => {
		if (!auth.viewer) {
			untrack(() => session.close());
			return;
		}
		untrack(() => {
			const repo = session.initialRepo();
			if (repo && session.status === 'closed') session.open(repo.owner, repo.name, repo.branch);
		});
	});

	beforeNavigate((navigation) => {
		if (!ui.dirty) return;
		navigation.cancel();
		// leaving the app: cancel() already makes the browser ask
		if (navigation.type === 'leave' || !navigation.to) return;
		const url = navigation.to.url;
		discardChanges().then((ok) => {
			if (ok) goto(url);
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{config.site.name}</title>
</svelte:head>

{#if isCallback}
	{@render children()}
{:else if auth.loading}
	<p class="p-10 text-center text-sm text-fd-muted-foreground">Loading…</p>
{:else if !auth.viewer}
	<SignIn />
{:else}
	<Header />
	{#if session.status === 'ready'}
		<div class="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 md:flex-row md:gap-8">
			<aside class="shrink-0 pt-4 md:sticky md:top-14 md:h-[calc(100vh-3.5rem)] md:w-52 md:overflow-y-auto md:py-6">
				<Sidebar />
			</aside>
			<main class="min-w-0 flex-1 pb-10 md:pt-6">
				{#key session.key}
					{@render children()}
				{/key}
			</main>
		</div>
	{:else}
		<main class="mx-auto max-w-sm px-4 py-16">
			{#if session.status === 'loading'}
				<p class="text-center text-sm text-fd-muted-foreground">Opening repository…</p>
			{:else}
				{#if session.error}
					<p class="notice notice-error mb-4">{session.error}</p>
					{#if initial}
						<button type="button" class="btn mb-4 w-full" onclick={() => session.open(initial.owner, initial.name, initial.branch)}>Try again</button>
					{/if}
				{/if}
				{#if config.allowRepoSwitch}
					<div class="card p-5"><RepoPicker /></div>
				{:else if !initial}
					<p class="notice notice-error">No repository is configured. Set repo.owner and repo.name in cms.config.ts.</p>
				{/if}
			{/if}
		</main>
	{/if}
{/if}

<Overlays />
