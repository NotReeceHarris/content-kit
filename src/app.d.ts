declare global {
	/** "owner/name" injected at build time from GITHUB_REPOSITORY (vite define) */
	const __CK_REPOSITORY__: string;

	namespace App {}
}

export {};
