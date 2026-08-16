/**
 * Scrollable transcript. Pairs tool results with their calls, renders the live
 * streaming message, and keeps the view pinned to the bottom while streaming
 * unless the user has scrolled up.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ToolResultMessage } from "@earendil-works/pi-ai";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { SessionUiState } from "../session-state.ts";
import { MessageView } from "./MessageView.tsx";
import { ToolCallView } from "./ToolCallView.tsx";

export interface MessageListProps {
	session: SessionUiState;
}

function collectToolCallIds(messages: AgentMessage[]): Set<string> {
	const ids = new Set<string>();
	for (const message of messages) {
		if ("role" in message && message.role === "assistant") {
			for (const block of message.content) {
				if (block.type === "toolCall") ids.add(block.id);
			}
		}
	}
	return ids;
}

export function MessageList({ session }: MessageListProps) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const pinnedRef = useRef(true);

	const toolResults = new Map<string, ToolResultMessage>();
	for (const message of session.messages) {
		if ("role" in message && message.role === "toolResult") {
			toolResults.set(message.toolCallId, message);
		}
	}
	const runningToolIds = new Set(session.runningTools.map((tool) => tool.toolCallId));

	const renderedToolCallIds = collectToolCallIds(session.messages);
	if (session.streamingMessage) {
		for (const block of session.streamingMessage.content) {
			if (block.type === "toolCall") renderedToolCallIds.add(block.id);
		}
	}
	const orphanTools = session.runningTools.filter((tool) => !renderedToolCallIds.has(tool.toolCallId));

	const onScroll = () => {
		const element = scrollRef.current;
		if (!element) return;
		pinnedRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
	};

	useLayoutEffect(() => {
		if (pinnedRef.current && scrollRef.current) {
			scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
		}
	});

	useEffect(() => {
		pinnedRef.current = true;
	}, [session.messages.length]);

	const empty = session.messages.length === 0 && !session.streamingMessage;

	return (
		<div className="message-list" ref={scrollRef} onScroll={onScroll}>
			{empty && (
				<div className="empty-state">
					<h1>pi</h1>
					<p>Ask the agent to read, edit, or run anything in {session.cwd ?? "your project"}.</p>
				</div>
			)}
			{session.messages.map((message, index) => {
				if ("role" in message && message.role === "toolResult" && renderedToolCallIds.has(message.toolCallId)) {
					return null;
				}
				return (
					<MessageView
						// biome-ignore lint/suspicious/noArrayIndexKey: transcript order is stable and append-only.
						key={index}
						message={message}
						toolResults={toolResults}
						runningToolIds={runningToolIds}
					/>
				);
			})}
			{session.streamingMessage && (
				<MessageView
					message={session.streamingMessage}
					toolResults={toolResults}
					runningToolIds={runningToolIds}
					streaming
				/>
			)}
			{orphanTools.map((tool) => (
				<div className="message message-assistant" key={tool.toolCallId}>
					<ToolCallView
						toolCall={{ type: "toolCall", id: tool.toolCallId, name: tool.toolName, arguments: tool.args as Record<string, unknown> }}
						running
					/>
				</div>
			))}
			{session.isStreaming && !session.streamingMessage && orphanTools.length === 0 && (
				<div className="thinking-indicator">
					<span className="dot" />
					<span className="dot" />
					<span className="dot" />
				</div>
			)}
		</div>
	);
}
