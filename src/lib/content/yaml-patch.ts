/**
 * Apply edits to YAML text while leaving untouched lines byte for byte.
 *
 * Re-serialising a whole document normalises things like the spacing before a
 * comment, which shows up as noise in diffs. So changed values are spliced into
 * the original text, and the result is only used if it reads back as exactly
 * the same data as a full document patch.
 */
import { Document, isMap, isScalar, isSeq, parse, parseDocument, Scalar, YAMLMap } from 'yaml';
import { deepEqual, isPlainObject } from '../utils';

type Values = Record<string, unknown>;

interface Splice {
	from: number;
	to: number;
	text: string;
}

/** Is there nothing worth writing for a key that doesn't exist yet? */
export function isBlank(value: unknown): boolean {
	if (value === undefined || value === null || value === '') return true;
	if (Array.isArray(value)) return value.length === 0;
	if (isPlainObject(value)) return Object.values(value).every(isBlank);
	return false;
}

export function prune(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(prune);
	if (!isPlainObject(value)) return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([, v]) => !isBlank(v))
			.map(([k, v]) => [k, prune(v)])
	);
}

/** Apply the difference between two maps onto a YAML document, key by key */
function patchDocument(doc: Document, path: string[], before: Values, after: Values) {
	for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
		const prev = before[key];
		const next = after[key];
		if (deepEqual(prev, next)) continue;
		const at = [...path, key];
		if (next === undefined) {
			doc.deleteIn(at);
		} else if (!(key in before) && isBlank(next)) {
			continue;
		} else if (isPlainObject(prev) && isPlainObject(next) && isMap(doc.getIn(at, true))) {
			patchDocument(doc, at, prev, next);
		} else {
			const old = doc.getIn(at, true);
			if (next === null || typeof next !== 'object') {
				// setting on the existing scalar keeps its quoting style and comment
				if (isScalar(old)) old.value = next;
				else doc.setIn(at, next);
			} else {
				const node = doc.createNode(prune(next));
				if ((isSeq(old) || isMap(old)) && (isSeq(node) || isMap(node))) node.flow = old.flow;
				doc.setIn(at, node);
			}
		}
	}
}

/** Follow the file's habits for list indentation and `[a, b]` padding */
export function stringifyYaml(doc: Document, original = ''): string {
	if (isMap(doc.contents) && doc.contents.items.length === 0) return '';
	return doc.toString({
		lineWidth: 0,
		indentSeq: !/^[^\s#-][^\n]*:[ \t]*\n- /m.test(original),
		flowCollectionPadding: !/\[[^\s\]]/.test(original)
	});
}

function parseMap(text: string): Document {
	const doc = parseDocument(text);
	if (doc.errors.length) throw new Error(doc.errors[0].message);
	if (!doc.contents) doc.contents = doc.createNode({}) as never;
	else if (isMap(doc.contents) && doc.contents.items.length === 0) doc.contents.flow = false;
	return doc;
}

function documentPatch(text: string, before: Values, after: Values): string {
	const doc = parseMap(text);
	patchDocument(doc, [], before, after);
	return stringifyYaml(doc, text);
}

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;

/** End of a pair's own lines, leaving following comments and blank lines alone */
function pairEnd(text: string, start: number, nodeEnd: number): number {
	const lines = text.slice(start, nodeEnd).split('\n');
	if (lines.at(-1) === '') lines.pop();
	while (lines.length > 1 && /^\s*(#.*)?$/.test(lines.at(-1)!)) lines.pop();
	const end = start + lines.join('\n').length;
	const newline = text.indexOf('\n', end);
	return newline < 0 ? text.length : newline + 1;
}

function scalarText(value: unknown, old: Scalar): string {
	const doc = new Document();
	const node = new Scalar(value);
	node.type = old.type;
	doc.contents = node as never;
	return doc.toString({ lineWidth: 0 }).replace(/\n$/, '');
}

const indentLines = (text: string, indent: string) => text.replace(/^(?=.)/gm, indent);

/** `key: value` serialised on its own, without the comments that sit above it */
function pairText(text: string, path: string[], before: Values, after: Values): string {
	const doc = parseMap(text);
	const key = path.at(-1)!;
	const only = (data: Values) => (key in data ? { [key]: data[key] } : {});
	patchDocument(doc, path.slice(0, -1), only(before), only(after));
	const parent = (path.length > 1 ? doc.getIn(path.slice(0, -1), true) : doc.contents) as YAMLMap;
	const pair = parent.items.find((p) => isScalar(p.key) && String(p.key.value) === key)!;
	(pair.key as Scalar).commentBefore = null;
	(pair.key as Scalar).spaceBefore = false;
	const single = new Document();
	const map = new YAMLMap();
	map.items.push(pair as never);
	single.contents = map as never;
	return stringifyYaml(single, text);
}

function collect(
	text: string,
	map: YAMLMap,
	path: string[],
	before: Values,
	after: Values,
	splices: Splice[]
) {
	const added: Values = {};
	let indent = '';
	let insertAt = text.length;

	const pairs = map.items.map((pair) => {
		const key = pair.key as Scalar;
		const value = pair.value as Scalar | null;
		const start = lineStart(text, key.range![0]);
		const end = pairEnd(text, start, (value?.range ?? key.range!)[2]);
		indent = text.slice(start, key.range![0]);
		insertAt = end;
		return { name: String(key.value), value, start, end };
	});

	for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
		const prev = before[name];
		const next = after[name];
		if (deepEqual(prev, next)) continue;
		const pair = pairs.find((p) => p.name === name);
		if (!pair) {
			if (!isBlank(next)) added[name] = prune(next);
			continue;
		}
		const { value, start, end } = pair;
		if (next === undefined) {
			splices.push({ from: start, to: end, text: '' });
			continue;
		}
		if (isPlainObject(prev) && isPlainObject(next) && isMap(value) && !value.flow) {
			collect(text, value, [...path, name], prev, next, splices);
			continue;
		}
		const inline =
			isScalar(value) &&
			(next === null || typeof next !== 'object') &&
			value.range![1] > value.range![0] &&
			value.type !== Scalar.BLOCK_LITERAL &&
			value.type !== Scalar.BLOCK_FOLDED;
		const replacement = inline ? scalarText(next, value) : '';
		if (inline && !replacement.includes('\n')) {
			splices.push({ from: value.range![0], to: value.range![1], text: replacement });
		} else {
			const lines = pairText(text, [...path, name], before, after);
			splices.push({ from: start, to: end, text: indentLines(lines, indent) });
		}
	}

	if (Object.keys(added).length) {
		const doc = new Document(added);
		splices.push({ from: insertAt, to: insertAt, text: indentLines(stringifyYaml(doc, text), indent) });
	}
}

function splicePatch(text: string, before: Values, after: Values): string | null {
	const { contents } = parseDocument(text);
	if (!isMap(contents) || contents.flow) return null;
	const splices: Splice[] = [];
	collect(text, contents, [], before, after, splices);
	// apply from the end so earlier offsets stay valid
	return splices
		.sort((a, b) => b.from - a.from || b.to - a.to)
		.reduce((out, s) => out.slice(0, s.from) + s.text + out.slice(s.to), text);
}

/** New YAML text (LF, newline-terminated, '' when empty) with the edits applied */
export function patchYaml(original: string, before: Values, after: Values): string {
	let text = original.replace(/\r\n/g, '\n');
	if (text && !text.endsWith('\n')) text += '\n';
	const safe = documentPatch(text, before, after);
	try {
		const spliced = splicePatch(text, before, after);
		if (spliced !== null && deepEqual(parse(spliced) ?? {}, parse(safe) ?? {})) return spliced;
	} catch {
		// fall back to the re-serialised document
	}
	return safe;
}
