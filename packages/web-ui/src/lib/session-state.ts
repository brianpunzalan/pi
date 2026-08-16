/**
 * Reduces the web event stream into a renderable session state.
 *
 * The agent emits fine-grained streaming events; `agent_end` always carries the
 * authoritative transcript, so the reducer leans on it to self-heal any drift
 * accumulated from the incremental `message_*` / `tool_execution_*` events.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { AssistantMessage } from "@earendil-works/pi-ai";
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

function isAssistant(message: AgentMessage): message is AssistantMessage {
	return "role" in message && message.role === "assistant";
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

		case "message_start":
			// Only the user message needs eager insertion; assistant/tool messages
			// arrive via message_update / turn_end.
			if ("role" in event.message && event.message.role === "user") {
				return { ...prev, messages: [...prev.messages, event.message] };
			}
			return prev;

		case "message_update":
			return isAssistant(event.message) ? { ...prev, streamingMessage: event.message } : prev;

		case "message_end":
			return isAssistant(event.message) ? { ...prev, streamingMessage: undefined } : prev;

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
