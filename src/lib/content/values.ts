/** Defaults and validation for form values */
import { isPlainObject } from '../utils';
import type { Field } from './schema';
import type { Values } from './entry';

const pad = (n: number) => String(n).padStart(2, '0');

export const DEFAULT_DATE = 'yyyy-MM-dd';
export const DEFAULT_DATETIME = "yyyy-MM-dd'T'HH:mm";

export function dateFormat(field: Pick<Field, 'options'>): string {
	if (typeof field.options.format === 'string') return field.options.format;
	return field.options.time ? DEFAULT_DATETIME : DEFAULT_DATE;
}

/** Format with the date-fns tokens that matter for content: y M d H m s */
export function formatDate(date: Date, format: string): string {
	const parts: Record<string, string> = {
		yyyy: String(date.getFullYear()).padStart(4, '0'),
		MM: pad(date.getMonth() + 1),
		dd: pad(date.getDate()),
		HH: pad(date.getHours()),
		mm: pad(date.getMinutes()),
		ss: pad(date.getSeconds())
	};
	return format.replace(/'([^']*)'|yyyy|MM|dd|HH|mm|ss/g, (token, quoted) =>
		quoted !== undefined ? quoted : parts[token]
	);
}

/** Strict inverse of formatDate: null unless the text matches the format exactly */
export function parseDate(text: string, format: string): Date | null {
	const order: string[] = [];
	const source = format.replace(
		/'([^']*)'|yyyy|MM|dd|HH|mm|ss|([.*+?^${}()|[\]\\])/g,
		(token, quoted, special) => {
			if (quoted !== undefined) return quoted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			if (special) return `\\${special}`;
			order.push(token);
			return token === 'yyyy' ? '(\\d{4})' : '(\\d{2})';
		}
	);
	const match = new RegExp(`^${source}$`).exec(text);
	if (!match) return null;
	const get = (token: string, fallback: number) => {
		const i = order.indexOf(token);
		return i < 0 ? fallback : Number(match[i + 1]);
	};
	// setFullYear, not the Date constructor, which reads years 0–99 as 1900+
	const date = new Date(2000, 0, 1);
	date.setFullYear(get('yyyy', 1970), get('MM', 1) - 1, get('dd', 1));
	date.setHours(get('HH', 0), get('mm', 0), get('ss', 0), 0);
	// reject rollovers such as 2026-02-31
	return formatDate(date, format) === text ? date : null;
}

export function defaultItem(field: Field, now = new Date()): unknown {
	if (field.default !== undefined) return structuredClone(field.default);
	switch (field.type) {
		case 'boolean':
			return false;
		case 'object':
			return defaultValues(field.fields, now);
		case 'uuid':
			return crypto.randomUUID();
		case 'date':
			return formatDate(now, dateFormat(field));
		default:
			return undefined;
	}
}

export function defaultValues(fields: Field[], now = new Date()): Values {
	const values: Values = {};
	for (const field of fields) {
		const value = field.list ? structuredClone(field.default ?? []) : defaultItem(field, now);
		if (value !== undefined && value !== '') values[field.name] = value;
	}
	return values;
}

const isMissing = (v: unknown) =>
	v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

function checkOne(field: Field, value: unknown): string | null {
	if ((field.type === 'string' || field.type === 'text') && typeof value === 'string') {
		const { minlength, maxlength } = field.options as { minlength?: number; maxlength?: number };
		// count characters, not UTF-16 units
		const length = [...value].length;
		if (minlength !== undefined && length < minlength) return `Needs at least ${minlength} characters`;
		if (maxlength !== undefined && length > maxlength) return `Allows at most ${maxlength} characters`;
	}
	if (field.pattern && typeof value === 'string') {
		try {
			if (!new RegExp(field.pattern.regex).test(value)) {
				return field.pattern.message ?? `Must match ${field.pattern.regex}`;
			}
		} catch {
			// an invalid pattern in the config must not block saving
		}
	}
	if (field.type === 'number') {
		if (typeof value !== 'number' || !Number.isFinite(value)) return 'Must be a number';
		const { min, max } = field.options as { min?: number; max?: number };
		if (min !== undefined && value < min) return `Must be at least ${min}`;
		if (max !== undefined && value > max) return `Must be at most ${max}`;
	}
	return null;
}

/** Errors keyed by dotted path, e.g. "seo.title" or "tags.0" */
export function validate(
	fields: Field[],
	values: Values,
	prefix = '',
	errors: Record<string, string> = {}
): Record<string, string> {
	for (const field of fields) {
		if (field.hidden || field.readonly) continue;
		const path = prefix + field.name;
		const value = values[field.name];
		if (isMissing(value)) {
			if (field.required) errors[path] = 'Required';
			continue;
		}

		const check = (item: unknown, at: string) => {
			if (field.type === 'object') {
				if (isPlainObject(item)) validate(field.fields, item, `${at}.`, errors);
				return;
			}
			if (isMissing(item)) return;
			const message = checkOne(field, item);
			if (message) errors[at] = message;
		};

		if (field.list) {
			if (!Array.isArray(value)) continue;
			const { min, max } = field.list;
			if (min !== undefined && value.length < min) errors[path] = `Needs at least ${min} items`;
			if (max !== undefined && value.length > max) errors[path] = `Allows at most ${max} items`;
			value.forEach((item, i) => check(item, `${path}.${i}`));
		} else {
			check(value, path);
		}
	}
	return errors;
}
