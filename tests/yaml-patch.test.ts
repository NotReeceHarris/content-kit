import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { patchYaml } from '$lib/content/yaml-patch';

const SOURCE = `# header
title:   Hello      # spaced out
summary: >
  folded text
  over two lines

# about the tags
tags:
  - a    # first
  - b
seo:
  description: Old   # nested
  keep:    1
links:
  - { label: Home, url: / }
note: |
  literal
last: 1
`;

const data = parse(SOURCE);

/** Patch one thing; the result must read back as the intended data */
function patch(change: Record<string, unknown>) {
	const after = { ...data, ...change };
	for (const [k, v] of Object.entries(change)) if (v === undefined) delete after[k];
	const out = patchYaml(SOURCE, data, after);
	expect(parse(out)).toEqual(after);
	return out;
}

describe('patchYaml', () => {
	it('changes a scalar without touching spacing anywhere', () => {
		expect(patch({ title: 'Bye' })).toBe(SOURCE.replace('Hello', 'Bye'));
	});

	it('replaces only the lines of a changed list, keeping the comment above it', () => {
		const out = patch({ tags: ['a', 'c'] });
		expect(out).toContain('# about the tags\ntags:\n');
		expect(out).toContain('title:   Hello      # spaced out');
		expect(out).toContain('  keep:    1');
	});

	it('edits, adds and removes nested keys in place', () => {
		expect(patch({ seo: { description: 'New', keep: 1 } })).toBe(SOURCE.replace('Old', 'New'));
		const added = patch({ seo: { ...data.seo, noindex: true } });
		expect(added).toBe(SOURCE.replace('  keep:    1\n', '  keep:    1\n  noindex: true\n'));
		const removed = patch({ seo: { description: 'Old' } });
		expect(removed).toBe(SOURCE.replace('  keep:    1\n', ''));
	});

	it('removes a block value and appends a new key', () => {
		const out = patch({ note: undefined, extra: ['x'] });
		expect(out).toBe(SOURCE.replace('note: |\n  literal\n', '') + 'extra:\n  - x\n');
	});

	it.each([
		['a block scalar', { note: 'other\ntext\n' }],
		['a folded scalar', { summary: 'short' }],
		['a scalar becoming multi-line', { title: 'two\nlines' }],
		['a list of maps', { links: [...data.links, { label: 'B', url: '/b' }] }],
		['a value that needs quoting', { title: 'yes: #1' }],
		['the last key', { last: 2 }],
		['several keys at once', { title: 'x', tags: [], last: undefined }]
	])('round-trips %s', (_, change) => {
		const out = patch(change);
		expect(out).toContain('# header');
	});
});
