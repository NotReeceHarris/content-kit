import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	define: {
		__CK_REPOSITORY__: JSON.stringify('')
	},
	resolve: {
		alias: {
			$lib: path.resolve(__dirname, 'src/lib')
		}
	},
	test: {
		environment: 'node',
		include: ['tests/**/*.test.ts']
	}
});
