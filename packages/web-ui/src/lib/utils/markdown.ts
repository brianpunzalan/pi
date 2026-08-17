/**
 * Markdown rendering: GitHub-flavored markdown via `marked`, sanitized with
 * DOMPurify before it reaches the DOM. Syntax highlighting is applied
 * separately by the {@link Markdown} component after mount.
 */

import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: false });

export function renderMarkdown(text: string): string {
	const html = marked.parse(text, { async: false });
	return DOMPurify.sanitize(html, { ADD_ATTR: ["target", "rel"] });
}
