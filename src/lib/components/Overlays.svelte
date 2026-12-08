<script lang="ts">
	// Global confirm/prompt dialog and toasts
	import { dismiss, ui } from '$lib/ui.svelte';
	import Modal from './Modal.svelte';
</script>

{#if ui.dialog}
	{@const dialog = ui.dialog}
	<Modal title={dialog.title} onclose={() => dialog.resolve(null)}>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				const input = e.currentTarget.elements.namedItem('value') as HTMLInputElement | null;
				dialog.resolve(input?.value ?? '');
			}}
		>
			{#if dialog.message}
				<p class="mb-3 text-sm text-fd-muted-foreground">{dialog.message}</p>
			{/if}
			{#if dialog.value !== undefined}
				<input name="value" value={dialog.value} class="input mb-3 font-mono" aria-label={dialog.title} />
			{/if}
			<div class="flex justify-end gap-2">
				<button type="button" class="btn" onclick={() => dialog.resolve(null)}>Cancel</button>
				<button type="submit" class="btn {dialog.danger ? 'btn-danger' : 'btn-primary'}">
					{dialog.confirmLabel}
				</button>
			</div>
		</form>
	</Modal>
{/if}

<div class="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2" role="status" aria-live="polite">
	{#each ui.toasts as toast (toast.id)}
		<div class="card flex items-start gap-2 p-3 text-sm shadow-xl {toast.kind === 'error' ? 'border-red-500/50' : ''}">
			<div class="min-w-0 flex-1">
				<p class="break-words {toast.kind === 'error' ? 'text-red-500' : ''}">{toast.message}</p>
				{#if toast.href}
					<a href={toast.href} target="_blank" rel="noreferrer" class="text-xs text-fd-link hover:underline">View commit</a>
				{/if}
			</div>
			<button type="button" class="text-fd-muted-foreground" onclick={() => dismiss(toast.id)} aria-label="Dismiss">✕</button>
		</div>
	{/each}
</div>
