<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { auth } from '$lib/auth.svelte';

	let error = $state<string | null>(null);

	onMount(async () => {
		const code = page.url.searchParams.get('code');
		const state = page.url.searchParams.get('state');
		if (!code || !state) {
			error = 'Missing OAuth parameters.';
			return;
		}
		try {
			await auth.completeOAuth(code, state);
			await goto(resolve('/'), { replaceState: true });
		} catch (err) {
			error = err instanceof Error ? err.message : 'Sign in failed.';
		}
	});
</script>

<main class="px-4 py-16 text-center">
	{#if error}
		<p class="font-medium text-red-500">{error}</p>
		<a href={resolve('/')} class="mt-2 inline-block text-sm text-fd-link hover:underline">Back</a>
	{:else}
		<p class="text-sm text-fd-muted-foreground">Completing sign in…</p>
	{/if}
</main>
