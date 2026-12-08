/**
 * A tiny Markdown renderer for the demo, which has no GitHub API to ask.
 * Everything is HTML-escaped first, so only the tags produced here can appear.
 */

const escape = (s: string) =>
	s.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
	);

const safeUrl = (url: string) => (/^(https?:|mailto:|\/(?!\/)|#|\.)/i.test(url) ? url : '#');

function inline(text: string): string {
	const code: string[] = [];
	return text
		.replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`)
		.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => `<img src="${safeUrl(url)}" alt="${alt}">`)
		.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `<a href="${safeUrl(url)}">${label}</a>`)
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/\*([^*]+)\*/g, '<em>$1</em>')
		.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[Number(i)]}</code>`);
}

export function renderDemoMarkdown(markdown: string): string {
	const blocks: string[] = [];
	const lines = escape(markdown.replace(/\r\n/g, '\n').replace(/\u0000/g, '')).split('\n');
	let i = 0;
	const take = (test: RegExp) => {
		const taken: string[] = [];
		while (i < lines.length && test.test(lines[i])) taken.push(lines[i++]);
		return taken;
	};

	while (i < lines.length) {
		const line = lines[i];
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		if (!line.trim()) {
			i++;
		} else if (line.startsWith('```')) {
			i++;
			const body = take(/^(?!```)/);
			i++;
			blocks.push(`<pre><code>${body.join('\n')}</code></pre>`);
		} else if (heading) {
			i++;
			const level = heading[1].length;
			blocks.push(`<h${level}>${inline(heading[2])}</h${level}>`);
		} else if (/^[-*]\s+/.test(line)) {
			const items = take(/^[-*]\s+/).map((l) => `<li>${inline(l.replace(/^[-*]\s+/, ''))}</li>`);
			blocks.push(`<ul>${items.join('')}</ul>`);
		} else if (/^\d+\.\s+/.test(line)) {
			const items = take(/^\d+\.\s+/).map((l) => `<li>${inline(l.replace(/^\d+\.\s+/, ''))}</li>`);
			blocks.push(`<ol>${items.join('')}</ol>`);
		} else if (line.startsWith('&gt;')) {
			const quote = take(/^&gt;/).map((l) => l.replace(/^&gt;\s?/, ''));
			blocks.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`);
		} else {
			const paragraph = [lines[i++], ...take(/^(?!\s*$|#{1,6}\s|```|[-*]\s|\d+\.\s|&gt;)/)];
			blocks.push(`<p>${inline(paragraph.join(' '))}</p>`);
		}
	}
	return blocks.join('\n');
}
