/**
 * Reduces the web event stream into a renderable session state.
 *
 * The agent emits fine-grained streaming events; `agent_end` always carries the
 * authoritative transcript, so the reducer leans on it to self-heal any drift
 * accumulated from the incremental `message_*` / `tool_execution_*` events.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { type AssistantMessage, parseStreamingJson, type ToolCall } from "@earendil-works/pi-ai";
import type { RpcSessionState, WebServerEvent } from "./protocol.ts";

/** A tool call that has started but not yet produced a final result. */
export interface RunningTool {
	toolCallId: string;
	toolName: string;
	args: unknown;
	partialResult?: unknown;
}

export interface SessionUiState {
	/** Committed transcript. */
	messages: AgentMessage[];
	/** Live partial assistant message while streaming, if any. */
	streamingMessage?: AssistantMessage;
	/** Tool calls currently executing. */
	runningTools: RunningTool[];
	/** Authoritative session metadata (model, thinking level, flags). */
	state?: RpcSessionState;
	/** Working directory of the agent. */
	cwd?: string;
	/** Agent version string. */
	version?: string;
	/** True from agent_start until agent_end. */
	isStreaming: boolean;
	/** True while a compaction is running. */
	isCompacting: boolean;
	/** Latest error surfaced by a failed/aborted turn. */
	errorMessage?: string;
	/** Active auto-retry banner, if retrying after a transient failure. */
	retry?: { attempt: number; maxAttempts: number; errorMessage: string };
	/** Queued steering / follow-up message previews. */
	queue: { steering: readonly string[]; followUp: readonly string[] };
}

export function initialSessionState(): SessionUiState {
	return {
		messages: [],
		runningTools: [],
		isStreaming: false,
		isCompacting: false,
		queue: { steering: [], followUp: [] },
	};
}

type MessageUpdateEvent = Extract<WebServerEvent, { type: "message_update" }>;
type StreamingToolCall = ToolCall & { partialJson?: string };

/**
 * Rebuild the streaming assistant message from the delta-only wire shape.
 * `message_update` does not carry the cumulative `message` snapshot; it carries
 * the provider delta plus cumulative usage.
 */
function applyMessageUpdate(message: AssistantMessage, event: MessageUpdateEvent): AssistantMessage {
	const next: AssistantMessage = {
		...message,
		content: message.content.map((block) => ({ ...block })),
		usage: event.usage,
	};
	const delta = event.assistantMessageEvent;

	switch (delta.type) {
		case "start":
		case "done":
		case "error":
			break;

		case "text_start":
			next.content[delta.contentIndex] = { type: "text", text: "" };
			break;

		case "text_delta": {
			const block = next.content[delta.contentIndex];
			if (block?.type === "text") {
				next.content[delta.contentIndex] = { ...block, text: block.text + delta.delta };
			}
			break;
		}

		case "text_end": {
			const block = next.content[delta.contentIndex];
			if (block?.type === "text") {
				next.content[delta.contentIndex] = { ...block, text: delta.content };
			}
			break;
		}

		case "thinking_start":
			next.content[delta.contentIndex] = { type: "thinking", thinking: "" };
			break;

		case "thinking_delta": {
			const block = next.content[delta.contentIndex];
			if (block?.type === "thinking") {
				next.content[delta.contentIndex] = { ...block, thinking: block.thinking + delta.delta };
			}
			break;
		}

		case "thinking_end": {
			const block = next.content[delta.contentIndex];
			if (block?.type === "thinking") {
				next.content[delta.contentIndex] = { ...block, thinking: delta.content };
			}
			break;
		}

		case "toolcall_start": {
			// The JSON projection drops the cumulative partial. Some providers also
			// carry the tool call id/name on this delta; when they don't,
			// `toolcall_end` replaces the placeholder with the finalized ToolCall.
			const enriched = delta as typeof delta & { id?: string; toolName?: string };
			next.content[delta.contentIndex] = {
				type: "toolCall",
				id: enriched.id ?? "",
				name: enriched.toolName ?? "",
				arguments: {},
				partialJson: "",
			} as StreamingToolCall;
			break;
		}

		case "toolcall_delta": {
			const block = next.content[delta.contentIndex];
			if (block?.type === "toolCall") {
				const partialJson = `${(block as StreamingToolCall).partialJson ?? ""}${delta.delta}`;
				next.content[delta.contentIndex] = {
					...block,
					arguments: parseStreamingJson<ToolCall["arguments"]>(partialJson),
					partialJson,
				} as StreamingToolCall;
			}
			break;
		}

		case "toolcall_end":
			next.content[delta.contentIndex] = delta.toolCall;
			break;
	}

	return next;
}

export function reduceSession(prev: SessionUiState, event: WebServerEvent): SessionUiState {
	switch (event.type) {
		case "web_snapshot":
			return {
				...prev,
				messages: event.messages,
				state: event.state,
				cwd: event.cwd,
				version: event.version,
				isStreaming: event.state.isStreaming,
				isCompacting: event.state.isCompacting,
				streamingMessage: undefined,
				runningTools: [],
			};

		case "agent_start":
			return { ...prev, isStreaming: true, errorMessage: undefined, retry: undefined };

		case "message_start": {
			if (!("role" in event.message)) return prev;
			if (event.message.role === "user") {
				// User messages need eager insertion; assistant messages stream via
				// message_update and are committed by turn_end.
				return { ...prev, messages: [...prev.messages, event.message] };
			}
			if (event.message.role === "assistant") {
				return { ...prev, streamingMessage: event.message };
			}
			return prev;
		}

		case "message_update":
			return prev.streamingMessage
				? { ...prev, streamingMessage: applyMessageUpdate(prev.streamingMessage, event) }
				: prev;

		case "message_end":
			return "role" in event.message && event.message.role === "assistant"
				? { ...prev, streamingMessage: undefined }
				: prev;

		case "turn_end":
			return {
				...prev,
				messages: [...prev.messages, event.message, ...event.toolResults],
				streamingMessage: undefined,
			};

		case "tool_execution_start":
			return {
				...prev,
				runningTools: [
					...prev.runningTools,
					{ toolCallId: event.toolCallId, toolName: event.toolName, args: event.args },
				],
			};

		case "tool_execution_update":
			return {
				...prev,
				runningTools: prev.runningTools.map((tool) =>
					tool.toolCallId === event.toolCallId ? { ...tool, partialResult: event.partialResult } : tool,
				),
			};

		case "tool_execution_end":
			return {
				...prev,
				runningTools: prev.runningTools.filter((tool) => tool.toolCallId !== event.toolCallId),
			};

		case "agent_end":
			return {
				...prev,
				messages: event.messages,
				streamingMessage: undefined,
				runningTools: [],
				isStreaming: event.willRetry,
			};

		case "turn_start":
		case "agent_settled":
		case "entry_appended":
		case "summarization_retry_scheduled":
		case "summarization_retry_attempt_start":
		case "summarization_retry_finished":
		case "bash_execution_update":
			// These events carry no additional UI state beyond what
			// agent_start / agent_end / compaction_* already track.
			return prev;

		case "queue_update":
			return { ...prev, queue: { steering: event.steering, followUp: event.followUp } };

		case "session_info_changed":
			return prev.state ? { ...prev, state: { ...prev.state, sessionName: event.name } } : prev;

		case "thinking_level_changed":
			return prev.state ? { ...prev, state: { ...prev.state, thinkingLevel: event.level } } : prev;

		case "compaction_start":
			return { ...prev, isCompacting: true };

		case "compaction_end":
			return { ...prev, isCompacting: false };

		case "auto_retry_start":
			return {
				...prev,
				retry: { attempt: event.attempt, maxAttempts: event.maxAttempts, errorMessage: event.errorMessage },
			};

		case "auto_retry_end":
			return { ...prev, retry: undefined };

		case "extension_error":
			return { ...prev, errorMessage: event.error };

		case "extension_ui_request":
			// Extension dialogs/toasts are handled by useAgentSession, not the
			// transcript reducer.
			return prev;

		case "response":
			return reduceResponse(prev, event);

		default:
			return prev;
	}
}

/** Fold the responses that change session metadata, so the UI stays in sync. */
function reduceResponse(prev: SessionUiState, event: Extract<WebServerEvent, { type: "response" }>): SessionUiState {
	if (event.success === false || !prev.state) return prev;
	switch (event.command) {
		case "get_state":
			return {
				...prev,
				state: event.data,
				isStreaming: event.data.isStreaming,
				isCompacting: event.data.isCompacting,
			};
		case "set_model":
			return { ...prev, state: { ...prev.state, model: event.data } };
		case "cycle_model":
			return event.data
				? { ...prev, state: { ...prev.state, model: event.data.model, thinkingLevel: event.data.thinkingLevel } }
				: prev;
		case "cycle_thinking_level":
			return event.data ? { ...prev, state: { ...prev.state, thinkingLevel: event.data.level } } : prev;
		default:
			return prev;
	}
}
