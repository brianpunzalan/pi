/**
 * Renders a single tool call together with its result (or running state).
 *
 * Mirrors what the TUI shows: a header with the tool name and its primary
 * argument, then the result body — a diff for edits, images inline, or text,
 * collapsed when long.
 */

import type { ImageContent, TextContent, ToolCall, ToolResultMessage } from "@earendil-works/pi-ai";
import { type ReactNode, useState } from "react";
import { contentToText, toolSummary } from "../utils/format.ts";
import { DiffView } from "./DiffView.tsx";
import { ChevronIcon, FileIcon, TerminalIcon, WrenchIcon } from "./icons.tsx";

export interface ToolCallViewProps {
	toolCall: ToolCall;
	result?: ToolResultMessage;
	running: boolean;
}

const COLLAPSE_THRESHOLD = 16;

function toolIcon(name: string): ReactNode {
	if (name === "bash") return <TerminalIcon className="tool-icon" />;
	if (name === "read" || name === "edit" || name === "write") return <FileIcon className="tool-icon" />;
	return <WrenchIcon className="tool-icon" />;
}

function isImage(block: TextContent | ImageContent): block is ImageContent {
	return block.type === "image";
}

function ResultBody({ result }: { result: ToolResultMessage }) {
	const diff = (result.details as { diff?: unknown } | undefined)?.diff;
	if (typeof diff === "string" && diff.length > 0) {
		return <DiffView diff={diff} />;
	}

	const images = result.content.filter(isImage);
	const text = contentToText(result.content);
	const lineCount = text ? text.split("\n").length : 0;
	const [expanded, setExpanded] = useState(false);
	const collapsible = lineCount > COLLAPSE_THRESHOLD;
	const shown = collapsible && !expanded ? text.split("\n").slice(0, COLLAPSE_THRESHOLD).join("\n") : text;

	return (
		<>
			{text && <pre className="tool-output">{shown}</pre>}
			{collapsible && (
				<button type="button" className="tool-expand" onClick={() => setExpanded((value) => !value)}>
					{expanded ? "Show less" : `Show ${lineCount - COLLAPSE_THRESHOLD} more lines`}
				</button>
			)}
			{images.map((image, index) => (
				<img
					// biome-ignore lint/suspicious/noArrayIndexKey: tool result images are positional.
					key={index}
					className="tool-image"
					src={`data:${image.mimeType};base64,${image.data}`}
					alt="tool result"
				/>
			))}
		</>
	);
}

export function ToolCallView({ toolCall, result, running }: ToolCallViewProps) {
	const summary = toolSummary(toolCall.arguments);
	const isError = result?.isError ?? false;
	const [showArgs, setShowArgs] = useState(false);

	return (
		<div className={`tool-call ${isError ? "tool-error" : ""} ${running ? "tool-running" : ""}`}>
			<button type="button" className="tool-header" onClick={() => setShowArgs((value) => !value)}>
				{toolIcon(toolCall.name)}
				<span className="tool-name">{toolCall.name}</span>
				{summary && <span className="tool-summary">{summary}</span>}
				{running ? <span className="tool-status running">running…</span> : null}
				<ChevronIcon className={`chevron ${showArgs ? "rotated" : ""}`} />
			</button>
			{showArgs && <pre className="tool-args">{JSON.stringify(toolCall.arguments, null, 2)}</pre>}
			{result && <ResultBody result={result} />}
		</div>
	);
}
