import { describe, expect, it } from 'vitest';
import { createEntry, parseEntry, serializeEntry, type Values } from '$lib/content/entry';
import { parseCmsSchema } from '$lib/content/schema';

const frontmatter = { format: 'frontmatter' as const };

/** Parse, apply a change, serialize */
function edit(source: string, change: (v: Values) => Values, format = frontmatter as never) {
	const entry = parseEntry(source, format);
	return serializeEntry(entry, change(entry.values));
}

const POST = `---
# a comment
title: "Hello"
date: 2026-01-02   # trailing comment
tags: [a, b]
layout: post
---

Body text.
`;

describe('front matter round trip', () => {
	it('returns an untouched file byte for byte', () => {
		expect(edit(POST, (v) => ({ ...v }))).toBe(POST);
	});

	it('changes only the edited key', () => {
		expect(edit(POST, (v) => ({ ...v, title: 'Goodbye' }))).toBe(
			POST.replace('"Hello"', '"Goodbye"')
		);
	});

	it('keeps comments, unknown keys and flow style when a list changes', () => {
		const out = edit(POST, (v) => ({ ...v, tags: ['a', 'b', 'c'] }));
		expect(out).toBe(POST.replace('[a, b]', '[a, b, c]'));
	});

	it('leaves the front matter verbatim when only the body changes', () => {
		const out = edit(POST, (v) => ({ ...v, body: 'New body.\n' }));
		expect(out).toBe(POST.replace('Body text.', 'New body.'));
	});

	it('preserves CRLF line endings and a BOM', () => {
		const source = '\uFEFF---\r\ntitle: A\r\ndraft: true\r\n---\r\n\r\nOne\r\n';
		// the textarea hands back LF
		const out = edit(source, (v) => ({ ...v, draft: false, body: 'One\nTwo\n' }));
		expect(out).toBe('\uFEFF---\r\ntitle: A\r\ndraft: false\r\n---\r\n\r\nOne\r\nTwo\r\n');
	});

	it('removes a cleared key and does not add blank ones', () => {
		const out = edit(POST, (v) => ({ ...v, layout: undefined, cover: '', seo: {} }));
		expect(out).toBe(POST.replace('layout: post\n', ''));
	});

	it('edits nested keys without rewriting their siblings', () => {
		const source = `---\nseo:\n  description: Old # keep\n  extra: 1\n---\nx\n`;
		const out = edit(source, (v) => ({
			...v,
			seo: { ...(v.seo as Values), description: 'New' }
		}));
		expect(out).toBe(source.replace('Old', 'New'));
	});

	it('keeps unindented lists unindented', () => {
		const source = `---\ntags:\n- a\n---\n`;
		expect(edit(source, (v) => ({ ...v, tags: ['a', 'b'] }))).toBe(`---\ntags:\n- a\n- b\n---\n`);
	});

	it('adds front matter to a file that had none', () => {
		const out = edit('Just text\n', (v) => ({ ...v, title: 'T' }));
		expect(out).toBe('---\ntitle: T\n---\n\nJust text\n');
	});

	it('handles empty front matter followed by a thematic break', () => {
		const source = '---\n---\nabove\n\n---\n\nbelow\n';
		expect(parseEntry(source, frontmatter).values).toEqual({ body: 'above\n\n---\n\nbelow\n' });
		expect(edit(source, (v) => ({ ...v, title: 'T' }))).toBe(
			'---\ntitle: T\n---\nabove\n\n---\n\nbelow\n'
		);
	});

	it.each([
		['broken YAML', '---\ntitle: [unclosed\n---\nx\n'],
		['an unclosed block', '---\ntitle: x\n'],
		['a list at the top', '---\n- a\n---\n']
	])('falls back to source editing for %s', (_, source) => {
		const entry = parseEntry(source, frontmatter);
		expect(entry.format).toBe('source');
		expect(entry.warning).toBeTruthy();
		expect(serializeEntry(entry, entry.values)).toBe(source);
	});
});

describe('data files', () => {
	const json = '{\n\t"name": "x",\n\t"other": [1, 2],\n\t"on": true\n}\n';

	it('keeps JSON key order, indentation and unknown keys', () => {
		const out = edit(json, (v) => ({ ...v, name: 'y' }), { format: 'json' } as never);
		expect(out).toBe(JSON.stringify({ name: 'y', other: [1, 2], on: true }, null, '\t') + '\n');
	});

	it('patches YAML files in place', () => {
		const source = 'a: 1 # one\nb: two\n';
		const out = edit(source, (v) => ({ ...v, b: 'three' }), { format: 'yaml' } as never);
		expect(out).toBe('a: 1 # one\nb: three\n');
	});

	it('shows a JSON array as source', () => {
		expect(parseEntry('[1]', { format: 'json' }).format).toBe('source');
	});
});

describe('new entries', () => {
	const [item] = parseCmsSchema(`
content:
  - name: posts
    type: collection
    path: posts
    fields:
      - { name: title, type: string }
      - { name: date, type: date }
      - { name: draft, type: boolean }
      - { name: cover, type: image }
      - { name: body, type: rich-text }
`).content;

	it('writes keys in schema order and skips blanks', () => {
		const text = createEntry(item, {
			body: 'Hi',
			draft: false,
			date: '2026-12-08',
			title: 'A: b',
			cover: ''
		});
		expect(text).toBe('---\ntitle: "A: b"\ndate: 2026-12-08\ndraft: false\n---\n\nHi\n');
		expect(parseEntry(text, item).values).toMatchObject({ title: 'A: b', date: '2026-12-08' });
	});

	it('writes JSON and YAML', () => {
		expect(createEntry({ ...item, format: 'json' }, { title: 'x' })).toBe('{\n  "title": "x"\n}\n');
		expect(createEntry({ ...item, format: 'yaml' }, { title: 'x' })).toBe('title: x\n');
	});
});
