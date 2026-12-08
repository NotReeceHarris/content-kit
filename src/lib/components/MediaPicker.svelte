<script lang="ts">
	import type { MediaSource } from '$lib/content/schema';
	import MediaLibrary from './MediaLibrary.svelte';
	import Modal from './Modal.svelte';

	let {
		source,
		extensions,
		folder,
		onpick,
		onclose
	}: {
		source: MediaSource;
		extensions?: string[];
		folder?: string;
		onpick: (publicPath: string) => void;
		onclose: () => void;
	} = $props();
</script>

<Modal title="Choose from {source.label}" {onclose} wide>
	<MediaLibrary {source} {extensions} {folder} {onpick} />
</Modal>
