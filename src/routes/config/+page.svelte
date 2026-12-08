<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { config } from '$lib/config';
	import { parseCmsSchema, STARTER_CONFIG } from '$lib/content/schema';
	import { ConflictError } from '$lib/github/backend';
	import { session } from '$lib/session.svelte';
	import { showError, toast, ui } from '$lib/ui.svelte';
	import { encodeUtf8 } from '$lib/utils';

	let saved = $state(untrack(() => session.configFile));
	let text = $state(untrack(() => session.configFile?.text ?? STARTER_CONFIG));
	let saving = $state(false);
	let conflict = $state(false);

	const check = $derived.by(() => {
		try {
			return { schema: parseCmsSchema(text), error: null };
		} catch (error) {
			return { schema: null, error: (error as Error).message };
		}
	});
	// compare without CRs: a textarea always reports LF
	const dirty = $derived(saved !== null && saved.text.replace(/\r\n/g, '\n') !== text.replace(/\r\n/g, '\n'));

	$effect(() => {
		ui.dirty = dirty;
	});
	onDestroy(() => (ui.dirty = false));

	async function save() {
		if (check.error || saving) return;
		saving = true;
		try {
			const content = saved?.text.includes('\r\n') ? text.replace(/\r?\n/g, '\r\n') : text;
			const result = await session.backend.commit(session.ref!, {
				message: `${saved ? 'Update' : 'Create'} ${config.configPath}`,
				additions: [{ path: config.configPath, content: encodeUtf8(content) }],
				expect: { [config.configPath]: saved?.sha ?? null }
			});
			await session.reloadConfig();
			saved = session.configFile;
			text = saved?.text ?? text;
			conflict = false;
			toast('Configuration saved.', 'ok', result.url);
		} catch (error) {
			if (error instanceof ConflictError) conflict = true;
			else showError(error);
		} finally {
			saving = false;
		}
	}

	async function reload() {
		try {
			await session.reloadConfig();
			saved = session.configFile;
			text = saved?.text ?? STARTER_CONFIG;
			conflict = false;
		} catch (error) {
			showError(error);
		}
	}
</script>

<div class="mx-auto max-w-3xl">
	<h1 class="text-2xl font-bold tracking-tight">Configuration</h1>
	<p class="mb-4 text-sm text-fd-muted-foreground">
		<span class="font-mono">{config.configPath}</span> describes the content in this repository, using the
		<a class="text-fd-link hover:underline" href="https://pagescms.org/docs/configuration/" target="_blank" rel="noreferrer">Pages CMS format</a>.
	</p>

	{#if conflict}
		<div class="notice notice-warning mb-4" role="alert">
			<p class="mb-2">The file changed on GitHub since you opened it.</p>
			<button type="button" class="btn btn-sm" onclick={reload}>Load theirs (discard mine)</button>
		</div>
	{/if}

	<textarea bind:value={text} rows="26" spellcheck="false" aria-label="Configuration" class="input mb-3 font-mono text-[13px] leading-6"></textarea>

	{#if check.error}
		<p class="notice notice-error mb-3">{check.error}</p>
	{:else if check.schema?.warnings.length}
		<ul class="notice notice-warning mb-3 list-disc pl-7">
			{#each check.schema.warnings as warning, i (i)}
				<li>{warning}</li>
			{/each}
		</ul>
	{/if}

	<button type="button" class="btn btn-primary" onclick={save} disabled={saving || Boolean(check.error) || (saved !== null && !dirty) || !session.info?.canPush}>
		{saving ? 'Committing…' : saved ? 'Commit changes' : `Create ${config.configPath}`}
	</button>
</div>
