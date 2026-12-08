/** Small cross-component UI state: toasts, dialogs and unsaved-change flags */

export interface Toast {
	id: number;
	message: string;
	kind: 'ok' | 'error';
	href?: string;
}

export interface Dialog {
	title: string;
	message?: string;
	confirmLabel: string;
	danger?: boolean;
	/** Present for prompts */
	value?: string;
	resolve: (result: string | null) => void;
}

export const ui = $state({
	toasts: [] as Toast[],
	dialog: null as Dialog | null,
	/** The open editor has unsaved changes */
	dirty: false,
	/** Inputs currently holding text that can't be saved (bad YAML) */
	invalid: 0
});

let nextId = 0;

export function toast(message: string, kind: Toast['kind'] = 'ok', href?: string) {
	const id = ++nextId;
	ui.toasts.push({ id, message, kind, href });
	setTimeout(() => dismiss(id), kind === 'error' ? 10000 : 5000);
}

export function dismiss(id: number) {
	ui.toasts = ui.toasts.filter((t) => t.id !== id);
}

export function showError(error: unknown) {
	toast(error instanceof Error ? error.message : 'Something went wrong.', 'error');
}

function open(dialog: Omit<Dialog, 'resolve'>): Promise<string | null> {
	ui.dialog?.resolve(null);
	return new Promise((resolve) => {
		ui.dialog = {
			...dialog,
			resolve: (result) => {
				ui.dialog = null;
				resolve(result);
			}
		};
	});
}

export async function confirmAction(options: {
	title: string;
	message?: string;
	confirmLabel: string;
	danger?: boolean;
}): Promise<boolean> {
	return (await open(options)) !== null;
}

export function promptFor(options: {
	title: string;
	message?: string;
	confirmLabel: string;
	value: string;
}): Promise<string | null> {
	return open(options);
}

/** Ask before throwing away unsaved edits. True = carry on. */
export async function discardChanges(): Promise<boolean> {
	if (!ui.dirty) return true;
	const ok = await confirmAction({
		title: 'Discard unsaved changes?',
		message: 'Your edits have not been committed.',
		confirmLabel: 'Discard',
		danger: true
	});
	if (ok) ui.dirty = false;
	return ok;
}

export function toggleTheme() {
	const dark = document.documentElement.classList.toggle('dark');
	try {
		localStorage.setItem('ck:theme', dark ? 'dark' : 'light');
	} catch {
		// private mode: the choice lasts until reload
	}
}
