import { describe, expect, it } from 'vitest';
import { entryPath, renderFilename, safeUploadName, toRepoPath } from '$lib/content/paths';
import { ConfigError, parseCmsSchema, STARTER_CONFIG } from '$lib/content/schema';
import { defaultValues, formatDate, parseDate, validate } from '$lib/content/values';
import { SEED } from '$lib/github/demo-seed';

describe('.pages.yml', () => {
	it('parses the starter and demo configurations without warnings', () => {
		expect(parseCmsSchema(STARTER_CONFIG).warnings).toEqual([]);
		const demo = parseCmsSchema(SEED['.pages.yml']);
		expect(demo.warnings).toEqual([]);
		expect(demo.content.map((c) => c.name)).toEqual(['posts', 'pages', 'settings']);
		// components resolve to their own fields
		const seo = demo.content[0].fields.find((f) => f.name === 'seo')!;
		expect(seo.type).toBe('object');
		expect(seo.fields.map((f) => f.name)).toEqual(['description', 'noindex']);
	});

	it('infers formats, media paths and groups', () => {
		const schema = parseCmsSchema(`
media: public/uploads
content:
  - type: group
    label: Data
    items:
      - { name: a, type: file, path: a.json, fields: [{ name: x }] }
      - { name: b, type: file, path: b.yml, fields: [{ name: x }] }
      - { name: c, type: file, path: c.toml, fields: [{ name: x }] }
      - { name: d, type: file, path: d.md }
`);
		expect(schema.content.map((c) => c.format)).toEqual(['json', 'yaml', 'source', 'source']);
		expect(schema.content[0].group).toBe('Data');
		expect(schema.media[0]).toMatchObject({ input: 'public/uploads', output: '/public/uploads' });
	});

	it('turns media categories into allowed extensions, unless extensions are listed', () => {
		const [images] = parseCmsSchema('media: { input: u, categories: [image] }').media;
		expect(images.extensions).toContain('png');
		expect(images.extensions).not.toContain('pdf');
		const [listed] = parseCmsSchema(
			'media: { input: u, categories: [image], extensions: [.PDF] }'
		).media;
		expect(listed.extensions).toEqual(['pdf']);
	});

	it('warns about, rather than rejects, unsupported features', () => {
		const schema = parseCmsSchema(`
actions: []
content:
  - name: a
    type: collection
    path: a
    fields: [{ name: x, type: wat }]
`);
		expect(schema.content[0].fields[0].type).toBe('block');
		expect(schema.warnings).toHaveLength(2);
	});

	it.each([
		'content: [{ name: a, type: collection, path: ../up }]',
		'content: [{ name: "a b", type: collection, path: a }]',
		'content: [{ name: a, type: nope, path: a }]',
		'content: [{ name: a, type: file, path: a }, { name: a, type: file, path: b }]',
		'media: { input: ".git" }',
		'content: ['
	])('rejects %s', (text) => {
		expect(() => parseCmsSchema(text)).toThrow(ConfigError);
	});
});

describe('paths', () => {
	const now = new Date(2026, 0, 5, 9, 7);

	it('expands filename templates with slugified values', () => {
		const values = { title: 'Héllo, World!', meta: { lang: 'EN' } };
		expect(renderFilename('{year}-{month}-{day}-{primary}.md', values, 'title', now)).toBe(
			'2026-01-05-hello-world.md'
		);
		expect(renderFilename('{fields.meta.lang}/{slug}.md', values, 'title', now)).toBe(
			'en/hello-world.md'
		);
		expect(renderFilename('{primary}.md', {}, 'title', now)).toBe('untitled.md');
	});

	it('refuses filenames that leave the folder', () => {
		for (const bad of ['../x.md', '/x.md', 'a//b.md', 'a\\b.md', '', '.git/config']) {
			expect(entryPath('posts', bad)).toBeNull();
		}
		expect(entryPath('posts', 'sub/x.md')).toBe('posts/sub/x.md');
	});

	it('makes upload names safe and unique', () => {
		expect(safeUploadName('My Photo (1).JPG')).toBe('my-photo-1.jpg');
		expect(safeUploadName('a.png', new Set(['a.png', 'a-2.png']))).toBe('a-3.png');
	});

	it('maps public paths back to the repository', () => {
		const media = [{ name: 'd', label: 'D', input: 'static/media', output: '/media' }];
		expect(toRepoPath(media, '/media/a%20b.png')).toBe('static/media/a b.png');
		expect(toRepoPath(media, '/media/../secret')).toBeNull();
		expect(toRepoPath(media, 'https://example.com/x.png')).toBeNull();
	});
});

describe('values', () => {
	it('formats and strictly parses dates', () => {
		expect(formatDate(new Date(2026, 2, 4), 'dd/MM/yyyy')).toBe('04/03/2026');
		expect(parseDate('04/03/2026', 'dd/MM/yyyy')?.getMonth()).toBe(2);
		expect(parseDate('2026-02-31', 'yyyy-MM-dd')).toBeNull();
		expect(parseDate('2026-02-01T10:00:00Z', "yyyy-MM-dd'T'HH:mm")).toBeNull();
		// a date input reports years like 0002 while the year is being typed
		expect(parseDate('0002-01-01', 'yyyy-MM-dd')).not.toBeNull();
	});

	const [item] = parseCmsSchema(`
content:
  - name: a
    type: collection
    path: a
    fields:
      - { name: title, required: true, pattern: { regex: '^[A-Z]', message: Capitalise } }
      - { name: n, type: number, options: { min: 1 } }
      - { name: tags, list: { max: 1 } }
      - { name: seo, fields: [{ name: d, required: true }] }
      - { name: flag, type: boolean }
`).content;

	it('enforces text length limits, counting characters', () => {
		const [limited] = parseCmsSchema(`
content:
  - name: a
    type: collection
    path: a
    fields: [{ name: t, type: text, options: { minlength: 2, maxlength: 3 } }]
`).content;
		expect(validate(limited.fields, { t: 'a' })).toEqual({ t: 'Needs at least 2 characters' });
		expect(validate(limited.fields, { t: 'abcd' })).toEqual({ t: 'Allows at most 3 characters' });
		expect(validate(limited.fields, { t: '👍👍👍' })).toEqual({});
	});

	it('builds defaults', () => {
		expect(defaultValues(item.fields)).toEqual({ tags: [], seo: {}, flag: false });
	});

	it('validates nested and list fields', () => {
		expect(validate(item.fields, { title: 'x', n: 0, tags: ['a', 'b'], seo: {} })).toEqual({
			title: 'Capitalise',
			n: 'Must be at least 1',
			tags: 'Allows at most 1 items',
			'seo.d': 'Required'
		});
		expect(validate(item.fields, { title: 'X', seo: { d: 'y' } })).toEqual({});
	});
});
