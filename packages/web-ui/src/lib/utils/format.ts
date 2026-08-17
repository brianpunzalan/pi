/**
 * Small display helpers shared across components.
 */

import type { Model } from "@earendil-works/pi-ai";

/** Short label for a model, e.g. "anthropic / claude-opus-4-8". */
export function modelLabel(model: Model<any> | undefined): string {
	if (!model) return "no model";
	return `${model.provider} / ${model.name}`;
}

/** Compact a filesystem path to its trailing segments for headers. */
export function shortenPath(path: string, segments = 2): string {
	const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
	if (parts.length <= segments) return path;
	return `…/${parts.slice(-segments).join("/")}`;
}

/** First argument worth showing next to a tool name (path, command, pattern). */
export function toolSummary(args: unknown): string {
	if (!args || typeof args !== "object") return "";
	const record = args as Record<string, unknown>;
	const candidate =
		record.path ??
		record.file_path ??
		record.filePath ??
		record.command ??
		record.pattern ??
		record.query ??
		record.url;
	return typeof candidate === "string" ? candidate : "";
}

/** Join text/content blocks into a single plain string. */
export function contentToText(content: string | Array<{ type: string; text?: string }>): string {
	if (typeof content === "string") return content;
	return content
		.filter((block) => block.type === "text" && typeof block.text === "string")
		.map((block) => block.text)
		.join("");
}

export function truncate(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}
