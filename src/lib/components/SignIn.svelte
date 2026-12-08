<script lang="ts">
	import { resolve } from '$app/paths';
	import { auth } from '$lib/auth.svelte';
	import { config } from '$lib/config';

	let token = $state('');
	let error = $state<string | null>(null);
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!token.trim()) return;
		busy = true;
		error = null;
		try {
			await auth.signInWithToken(token);
			token = '';
		} catch (err) {
			error = err instanceof Error ? err.message : 'Sign in failed.';
		} finally {
			busy = false;
		}
	}
</script>

<main class="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4 py-10">
	<div class="text-center">
		<h1 class="text-2xl font-bold tracking-tight">{config.site.name}</h1>
		<p class="mt-1 text-sm text-fd-muted-foreground">{config.site.description}</p>
	</div>

	<div class="card p-5">
		{#if auth.oauthAvailable}
			<button type="button" class="btn btn-primary w-full" onclick={() => auth.beginOAuth(`${location.origin}${resolve('/auth/callback')}`)}>
				Continue with GitHub
			</button>
		{/if}

		{#if config.auth.allowToken}
			<form onsubmit={submit} class={auth.oauthAvailable ? 'mt-4 border-t border-fd-border pt-4' : ''}>
				<label class="mb-1 block text-sm font-medium" for="ck-token">Personal access token</label>
				<input id="ck-token" type="password" bind:value={token} placeholder="github_pat_…" autocomplete="off" class="input mb-2" />
				<p class="mb-3 text-xs text-fd-muted-foreground">
					Create a
					<a class="text-fd-link hover:underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained token</a>
					for your content repository with <span class="font-mono">Contents: read and write</span>. It is stored only in this browser.
				</p>
				{#if error}
					<p class="mb-3 text-sm text-red-500">{error}</p>
				{/if}
				<button type="submit" class="btn w-full {auth.oauthAvailable ? '' : 'btn-primary'}" disabled={busy || !token.trim()}>
					{busy ? 'Signing in…' : 'Sign in with token'}
				</button>
			</form>
		{:else if !auth.oauthAvailable}
			<p class="notice notice-error">No sign-in method is enabled. Check cms.config.ts.</p>
		{/if}
	</div>

	{#if config.demo}
		<button type="button" class="btn" onclick={() => auth.signInDemo()}>Try the demo (no account needed)</button>
	{/if}
</main>
