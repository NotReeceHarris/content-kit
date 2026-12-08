/**
 * Reader for the content repository's `.pages.yml` — a practical subset of the
 * Pages CMS configuration format, so existing configs mostly work unchanged.
 * https://pagescms.org/docs/configuration/
 */
import { parse } from 'yaml';
import { extname, isPlainObject, isSafePath } from '../utils';
import { CATEGORY_EXTENSIONS } from './paths';

export const FIELD_TYPES = [
	'string',
	'text',
	'rich-text',
	'code',
	'number',
	'boolean',
	'date',
	'select',
	'reference',
	'image',
	'file',
	'object',
	'block',
	'uuid'
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface Field {
	name: string;
	type: FieldType;
	label: string;
	description?: string;
	required: boolean;
	readonly: boolean;
	hidden: boolean;
	default?: unknown;
	list: false | { min?: number; max?: number };
	pattern?: { regex: string; message?: string };
	options: Record<string, unknown>;
	fields: Field[];
}

/** How a file is read and written */
export type Format = 'frontmatter' | 'json' | 'yaml' | 'source';

export interface ContentItem {
	type: 'collection' | 'file';
	name: string;
	label: string;
	/** Folder (collection) or file (file), relative to the repository root */
	path: string;
	/** Sidebar group label, when nested under a `group` */
	group?: string;
	fields: Field[];
	format: Format;
	/** Filename template for new entries */
	filename: string;
	/** Extensions listed in a collection */
	extensions: string[];
	view: { fields: string[]; primary: string; sort: string; order: 'asc' | 'desc' };
	subfolders: boolean;
	exclude: string[];
	operations: { create: boolean; rename: boolean; delete: boolean };
}

export interface MediaSource {
	name: string;
	label: string;
	/** Folder in the repository */
	input: string;
	/** Prefix written into content */
	output: string;
	extensions?: string[];
}

export interface CmsSchema {
	media: MediaSource[];
	content: ContentItem[];
	/** Things that were ignored or downgraded, shown on the configuration page */
	warnings: string[];
}

export class ConfigError extends Error {}

const trimSlashes = (s: string) => s.replace(/^\/+|\/+$/g, '');
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const asStrings = (v: unknown) => asArray(v).filter((x): x is string => typeof x === 'string');
const asText = (v: unknown) => (typeof v === 'string' ? v : undefined);

function repoPath(value: unknown, where: string): string {
	const path = trimSlashes(asText(value) ?? '');
	if (!isSafePath(path)) throw new ConfigError(`${where}: "path" is missing or invalid.`);
	return path;
}

function parseMedia(raw: unknown): MediaSource[] {
	if (raw == null) return [];
	return asArray(raw).map((item, i) => {
		const source = typeof item === 'string' ? { input: item } : item;
		if (!isPlainObject(source)) throw new ConfigError('"media" entries must be a path or a map.');
		const input = trimSlashes(asText(source.input) ?? '');
		if (!isSafePath(input)) throw new ConfigError('media: "input" is missing or invalid.');
		const name = asText(source.name) ?? (i === 0 ? 'default' : `media-${i + 1}`);
		const output = asText(source.output) ?? `/${input}`;
		// explicit extensions win over categories
		const listed = asStrings(source.extensions).map((e) => e.replace(/^\./, '').toLowerCase());
		const extensions = listed.length
			? listed
			: asStrings(source.categories).flatMap((c) => CATEGORY_EXTENSIONS[c] ?? []);
		return {
			name,
			label: asText(source.label) ?? (name === 'default' ? 'Media' : name),
			input,
			output: output.replace(/\/+$/, ''),
			extensions: extensions.length ? extensions : undefined
		};
	});
}

type Components = Record<string, unknown>;

function parseFields(
	raw: unknown,
	where: string,
	components: Components,
	warnings: string[],
	depth = 0
): Field[] {
	if (raw == null) return [];
	if (!Array.isArray(raw)) throw new ConfigError(`${where}: "fields" must be a list.`);
	if (depth > 8) throw new ConfigError(`${where}: fields are nested too deeply.`);
	return raw.map((entry) => {
		if (!isPlainObject(entry)) throw new ConfigError(`${where}: every field must be a map.`);
		let def = entry;
		if (typeof def.component === 'string') {
			const component = components[def.component];
			if (!isPlainObject(component)) {
				throw new ConfigError(`${where}: unknown component "${def.component}".`);
			}
			// the field's own keys win, but the component decides the type
			def = { ...component, ...def, type: component.type ?? def.type };
		}
		const name = asText(def.name);
		if (!name) throw new ConfigError(`${where}: every field needs a "name".`);
		const at = `${where}.${name}`;
		const children = parseFields(def.fields, at, components, warnings, depth + 1);

		let type = (asText(def.type) ?? (children.length ? 'object' : 'string')) as FieldType;
		if (!FIELD_TYPES.includes(type)) {
			warnings.push(`${at}: unknown type "${type}", edited as raw YAML.`);
			type = 'block';
		} else if (type === 'block') {
			warnings.push(`${at}: "block" fields are edited as raw YAML.`);
		} else if (type === 'reference') {
			warnings.push(`${at}: "reference" fields are edited as plain text.`);
		}

		const list = isPlainObject(def.list)
			? { min: def.list.min as number | undefined, max: def.list.max as number | undefined }
			: def.list
				? {}
				: false;
		const pattern =
			typeof def.pattern === 'string'
				? { regex: def.pattern }
				: isPlainObject(def.pattern) && typeof def.pattern.regex === 'string'
					? { regex: def.pattern.regex, message: asText(def.pattern.message) }
					: undefined;

		return {
			name,
			type,
			label: def.label === false ? '' : (asText(def.label) ?? name),
			description: asText(def.description),
			required: def.required === true,
			readonly: def.readonly === true,
			hidden: def.hidden === true,
			default: def.default,
			list,
			pattern,
			options: isPlainObject(def.options) ? def.options : {},
			fields: children
		};
	});
}

function formatFor(declared: string | undefined, extension: string, hasFields: boolean): Format {
	if (declared) {
		if (declared === 'yaml-frontmatter') return 'frontmatter';
		if (declared === 'json' || declared === 'yaml') return declared;
		return 'source';
	}
	if (!hasFields) return 'source';
	if (extension === 'json') return 'json';
	if (extension === 'yml' || extension === 'yaml') return 'yaml';
	if (extension === 'toml' || extension === 'csv') return 'source';
	return 'frontmatter';
}

function primaryField(fields: Field[], declared: string | undefined): string {
	if (declared) return declared;
	const byName = ['title', 'name', 'label'].find((n) => fields.some((f) => f.name === n));
	if (byName) return byName;
	return fields.find((f) => ['string', 'text', 'number', 'date'].includes(f.type))?.name ?? '';
}

function parseItem(
	raw: Record<string, unknown>,
	type: 'collection' | 'file',
	group: string | undefined,
	components: Components,
	warnings: string[]
): ContentItem {
	const name = asText(raw.name);
	if (!name || !/^[\w-]+$/.test(name)) {
		throw new ConfigError('Every content entry needs a "name" (letters, numbers, - and _).');
	}
	const path = repoPath(raw.path, name);
	const fields = parseFields(raw.fields, name, components, warnings);
	const declared = asText(raw.format);

	const filenameRaw = isPlainObject(raw.filename) ? raw.filename.template : raw.filename;
	let filename = asText(filenameRaw);
	const explicit = filename !== undefined;
	filename ??= '{year}-{month}-{day}-{primary}.md';
	if (!explicit && declared === 'json') filename = filename.replace(/\.md$/, '.json');
	if (!explicit && declared === 'yaml') filename = filename.replace(/\.md$/, '.yml');

	const extension = type === 'file' ? extname(path) : extname(filename);
	const format = formatFor(declared, extension, fields.length > 0);
	if (declared && format === 'source' && !['code', 'raw'].includes(declared)) {
		warnings.push(`${name}: format "${declared}" isn't supported yet, edited as source.`);
	}

	const view = isPlainObject(raw.view) ? raw.view : {};
	const sort = isPlainObject(view.default) ? view.default : {};
	const primary = primaryField(fields, asText(view.primary));
	const viewFields = asStrings(view.fields);
	const ops = isPlainObject(raw.operations) ? raw.operations : {};
	const allowed = (key: string) => raw.operations !== false && ops[key] !== false;

	return {
		type,
		name,
		label: asText(raw.label) ?? name,
		path,
		group,
		fields,
		format,
		filename,
		extensions:
			!explicit && extension === 'md' ? ['md', 'mdx', 'markdown'] : extension ? [extension] : [],
		view: {
			fields: viewFields.length ? viewFields : primary ? [primary] : [],
			primary,
			sort: asText(sort.sort) ?? '',
			order: sort.order === 'asc' ? 'asc' : 'desc'
		},
		subfolders: raw.subfolders !== false,
		exclude: asStrings(raw.exclude),
		operations: { create: allowed('create'), rename: allowed('rename'), delete: allowed('delete') }
	};
}

export function parseCmsSchema(text: string): CmsSchema {
	let raw: unknown;
	try {
		raw = parse(text, { maxAliasCount: 50 });
	} catch (error) {
		throw new ConfigError(`Invalid YAML: ${(error as Error).message}`);
	}
	if (raw == null) return { media: [], content: [], warnings: [] };
	if (!isPlainObject(raw)) throw new ConfigError('The configuration must be a YAML map.');

	const warnings: string[] = [];
	const components = isPlainObject(raw.components) ? raw.components : {};
	const content: ContentItem[] = [];

	const walk = (entries: unknown, group?: string, depth = 0) => {
		if (entries == null) return;
		if (!Array.isArray(entries)) throw new ConfigError('"content" must be a list.');
		if (depth > 4) throw new ConfigError('Content groups are nested too deeply.');
		for (const entry of entries) {
			if (!isPlainObject(entry)) throw new ConfigError('Every content entry must be a map.');
			if (entry.type === 'group') {
				walk(entry.items, asText(entry.label) ?? asText(entry.name), depth + 1);
			} else if (entry.type === 'collection' || entry.type === 'file') {
				content.push(parseItem(entry, entry.type, group, components, warnings));
			} else {
				throw new ConfigError(`Unknown content type "${String(entry.type)}".`);
			}
		}
	};
	walk(raw.content);

	const seen = new Set<string>();
	for (const item of content) {
		if (seen.has(item.name)) throw new ConfigError(`Duplicate content name "${item.name}".`);
		seen.add(item.name);
	}
	for (const key of ['actions', 'i18n']) {
		if (raw[key] != null) warnings.push(`"${key}" isn't supported yet and was ignored.`);
	}

	return { media: parseMedia(raw.media), content, warnings };
}

export const STARTER_CONFIG = `# Content Kit reads this file to know what can be edited.
# Format: https://pagescms.org/docs/configuration/
media:
  input: media
  output: /media

content:
  - name: posts
    label: Posts
    type: collection
    path: content/posts
    filename: '{year}-{month}-{day}-{primary}.md'
    view:
      fields: [title, date]
      default: { sort: date, order: desc }
    fields:
      - { name: title, label: Title, type: string, required: true }
      - { name: date, label: Date, type: date }
      - { name: draft, label: Draft, type: boolean }
      - { name: body, label: Body, type: rich-text }
`;
