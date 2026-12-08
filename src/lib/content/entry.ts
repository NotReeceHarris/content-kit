/**
 * Reading and writing content files.
 *
 * The rule: a save only touches what the editor changed. Keys the schema
 * doesn't know about, comments, key order, quoting and line endings survive,
 * and a file with no changes is returned byte for byte.
 */
import { parseDocument } from 'yaml';
import { deepEqual, isPlainObject } from '../utils';
import type { ContentItem, Format } from './schema';
import { isBlank, patchYaml, prune, stringifyYaml } from './yaml-patch';

export type Values = Record<string, unknown>;

export interface ParsedEntry {
	/** 'source' = edit the raw text (unsupported or unparsable files) */
	format: Format;
	values: Values;
	source: string;
	warning?: string;
}

interface Frontmatter {
	yaml: string;
	body: string;
	/** Blank lines between the closing --- and the body */
	gap: string;
}

const FRONTMATTER = /^---[ \t]*\r?\n(?:---|([\s\S]*?)\r?\n---)[ \t]*(?:\r?\n|$)/;

const bomOf = (text: string) => (text.startsWith('\uFEFF') ? '\uFEFF' : '');
const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');
const withEol = (text: string, eol: string) => text.replace(/\r\n/g, '\n').replace(/\n/g, eol);

function splitFrontmatter(source: string): Frontmatter | null {
	const text = source.slice(bomOf(source).length);
	const match = FRONTMATTER.exec(text);
	if (!match) return null;
	const rest = text.slice(match[0].length);
	const gap = /^(?:[ \t]*\r?\n)*/.exec(rest)![0];
	return { yaml: match[1] ?? '', body: rest.slice(gap.length), gap };
}

function readYaml(text: string): Values {
	const doc = parseDocument(text);
	if (doc.errors.length) throw new Error(doc.errors[0].message);
	const data = doc.toJS({ maxAliasCount: 50 }) ?? {};
	if (!isPlainObject(data)) throw new Error('The data is not a map of keys.');
	return data;
}

export function parseEntry(source: string, item: Pick<ContentItem, 'format'>): ParsedEntry {
	const asSource = (warning?: string): ParsedEntry => ({
		format: 'source',
		values: { source },
		source,
		warning
	});

	if (item.format === 'source') return asSource();
	try {
		if (item.format === 'json') {
			const data = JSON.parse(source.slice(bomOf(source).length) || '{}');
			if (!isPlainObject(data)) return asSource('This file is not a JSON object.');
			return { format: 'json', values: data, source };
		}
		if (item.format === 'yaml') {
			return { format: 'yaml', values: readYaml(source.slice(bomOf(source).length)), source };
		}
		const parts = splitFrontmatter(source);
		if (!parts) {
			const body = source.slice(bomOf(source).length);
			if (/^---[ \t]*\r?\n/.test(body)) return asSource('The front matter is never closed.');
			return { format: 'frontmatter', values: { body }, source };
		}
		return {
			format: 'frontmatter',
			values: { ...readYaml(parts.yaml), body: parts.body },
			source
		};
	} catch (error) {
		return asSource(`Couldn't parse this file, so it's shown as text. ${(error as Error).message}`);
	}
}

function jsonText(data: unknown, original: string | null): string {
	const indent = original ? (/\n([ \t]+)/.exec(original)?.[1] ?? 2) : 2;
	const eol = original ? eolOf(original) : '\n';
	const newline = original === null || /\n$/.test(original) ? '\n' : '';
	return withEol(JSON.stringify(data, null, indent) + newline, eol);
}

/** Merge edits into the original object, keeping its key order */
function patchJson(before: Values, after: Values): Values {
	const result: Values = {};
	for (const key of Object.keys(before)) {
		if (after[key] !== undefined) result[key] = after[key];
	}
	for (const [key, value] of Object.entries(after)) {
		if (!(key in before) && !isBlank(value)) result[key] = prune(value);
	}
	return result;
}

/** Text to commit for an edited entry */
export function serializeEntry(entry: ParsedEntry, values: Values): string {
	const { source, format } = entry;
	if (format === 'source') return withEol(String(values.source ?? ''), eolOf(source));
	if (deepEqual(entry.values, values)) return source;

	const bom = bomOf(source);
	const eol = eolOf(source);

	if (format === 'json') return bom + jsonText(patchJson(entry.values, values), source);
	if (format === 'yaml') {
		return bom + withEol(patchYaml(source.slice(bom.length), entry.values, values), eol);
	}

	const parts = splitFrontmatter(source);
	const { body: oldBody = '', ...oldData } = entry.values;
	const { body: newBody = '', ...newData } = values;

	let yaml = parts?.yaml ?? '';
	if (!deepEqual(oldData, newData)) {
		yaml = patchYaml(yaml, oldData, newData).replace(/\n$/, '');
	}
	const body = newBody === oldBody ? String(oldBody) : withEol(String(newBody ?? ''), eol);
	if (!parts && !yaml) return bom + body;

	const header = withEol(yaml ? `---\n${yaml}\n---\n` : '---\n---\n', eol);
	const gap = parts ? parts.gap || (parts.body ? '' : eol) : eol;
	return bom + header + (body ? gap + body : '');
}

/** Text for a brand new entry, keys in schema order */
export function createEntry(item: Pick<ContentItem, 'format' | 'fields'>, values: Values): string {
	if (item.format === 'source') return String(values.source ?? '');

	const ordered: Values = {};
	const names = item.fields.map((f) => f.name);
	for (const key of [...names, ...Object.keys(values).filter((k) => !names.includes(k))]) {
		if (!isBlank(values[key])) ordered[key] = prune(values[key]);
	}

	if (item.format === 'json') return jsonText(ordered, null);

	const toYaml = (data: Values) => {
		const doc = parseDocument('');
		doc.contents = doc.createNode(data) as never;
		return stringifyYaml(doc);
	};
	if (item.format === 'yaml') return toYaml(ordered);

	const { body, ...data } = ordered;
	const header = `---\n${toYaml(data)}---\n`;
	const content = String(body ?? '');
	return content ? `${header}\n${content.replace(/\n*$/, '\n')}` : header;
}
