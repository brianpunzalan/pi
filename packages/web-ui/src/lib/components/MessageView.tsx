/**
 * Renders one transcript message, dispatching on its role.
 *
 * Assistant messages interleave text, reasoning, and tool calls; each tool call
 * is paired with its result (resolved from `toolResults`) so they render as one
 * unit, the way the TUI groups them.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ImageContent, ToolResultMessage } from "@earendil-works/pi-ai";
import { contentToText } from "../utils/format.ts";
import { Markdown } from "./Markdown.tsx";
import { ThinkingView } from "./ThinkingView.tsx";
import { ToolCallView } from "./ToolCallView.tsx";

export interface MessageViewProps {
	message: AgentMessage;
	toolResults: Map<string, ToolResultMessage>;
	runningToolIds: Set<string>;
	/** True for the live streaming assistant message (keeps reasoning expanded). */
	streaming?: boolean;
}

function UserImages({ content }: { content: ImageContent[] }) {
	if (content.length === 0) return null;
	return (
		<div className="user-images">
			{content.map((image, index) => (
				<img
					// biome-ignore lint/suspicious/noArrayIndexKey: attachments are positional.
					key={index}
					src={`data:${image.mimeType};base64,${image.data}`}
					alt="attachment"
				/>
			))}
		</div>
	);
}

export function MessageView({ message, toolResults, runningToolIds, streaming }: MessageViewProps) {
	switch (message.role) {
		case "user": {
			const images = Array.isArray(message.content) ? message.content.filter((b) => b.type === "image") : [];
			return (
				<div className="message message-user">
					<div className="bubble">
						<pre className="user-text">{contentToText(message.content)}</pre>
						<UserImages content={images} />
					</div>
				</div>
			);
		}

		case "assistant":
			return (
				<div className="message message-assistant">
					{message.content.map((block, index) => {
						const key = `${index}-${block.type}`;
						if (block.type === "text") {
							return block.text.trim() ? <Markdown key={key} text={block.text} /> : null;
						}
						if (block.type === "thinking") {
							return <ThinkingView key={key} thinking={block} defaultOpen={streaming} />;
						}
						return (
							<ToolCallView
								key={block.id}
								toolCall={block}
								result={toolResults.get(block.id)}
								running={runningToolIds.has(block.id) || !toolResults.has(block.id)}
							/>
						);
					})}
					{message.errorMessage && <div className="message-error">{message.errorMessage}</div>}
				</div>
			);

		case "toolResult":
			return (
				<div className="message message-assistant">
					<ToolCallView
						toolCall={{ type: "toolCall", id: message.toolCallId, name: message.toolName, arguments: {} }}
						result={message}
						running={false}
					/>
				</div>
			);

		case "bashExecution":
			return (
				<div className="message message-assistant">
					<div className="tool-call">
						<div className="tool-header static">
							<span className="tool-name">bash</span>
							<span className="tool-summary">{message.command}</span>
						</div>
						{message.output && <pre className="tool-output">{message.output}</pre>}
					</div>
				</div>
			);

		case "custom":
			return message.display ? (
				<div className="message message-assistant">
					<Markdown text={contentToText(message.content)} />
				</div>
			) : null;

		case "branchSummary":
		case "compactionSummary":
			return (
				<div className="message message-summary">
					<div className="summary-label">{message.role === "compactionSummary" ? "Compacted" : "Branch summary"}</div>
					<Markdown text={message.summary} />
				</div>
			);

		default:
			return null;
	}
}
