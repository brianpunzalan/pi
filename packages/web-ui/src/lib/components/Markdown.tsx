/**
 * Renders sanitized markdown and applies syntax highlighting after mount.
 */

import hljs from "highlight.js";
import { useEffect, useMemo, useRef } from "react";
import { renderMarkdown } from "../utils/markdown.ts";

export interface MarkdownProps {
	text: string;
}

export function Markdown({ text }: MarkdownProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const html = useMemo(() => renderMarkdown(text), [text]);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		for (const block of container.querySelectorAll("pre code")) {
			hljs.highlightElement(block as HTMLElement);
		}
	}, [html]);

	// biome-ignore lint/security/noDangerouslySetInnerHtml: content is sanitized in renderMarkdown.
	return <div ref={containerRef} className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
}
