/**
 * Wire protocol for the pi web client/server.
 *
 * The browser speaks the same JSON protocol as the coding agent's RPC mode: it
 * POSTs {@link RpcCommand}s (and {@link RpcExtensionUIResponse}s) to
 * `/api/command` and receives {@link WebServerEvent}s over the `/api/events`
 * SSE stream. `@earendil-works/pi-web-server` bridges this to a `pi --mode rpc`
 * subprocess.
 *
 * The base RPC types are re-exported from `@earendil-works/pi-coding-agent`.
 * The two web-specific additions ({@link RpcSlashCommand} and
 * {@link WebSnapshotEvent}) are defined here so this library stays the single
 * source of truth for the web wire protocol.
 *
 * All imports here are type-only so the browser bundle never pulls in the
 * Node-only coding-agent runtime.
 */

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type {
	AgentSessionEvent,
	JsonAgentSessionEvent,
	RpcCommand,
	RpcExtensionUIRequest,
	RpcExtensionUIResponse,
	RpcResponse,
	RpcSessionState,
	SourceInfo,
} from "@earendil-works/pi-coding-agent";

export type {
	AgentSessionEvent,
	JsonAgentSessionEvent,
	RpcCommand,
	RpcExtensionUIRequest,
	RpcExtensionUIResponse,
	RpcResponse,
	RpcSessionState,
};

/** A slash command available for invocation via `prompt` (from `get_commands`). */
export interface RpcSlashCommand {
	/** Command name (without leading slash). */
	name: string;
	/** Human-readable description. */
	description?: string;
	/** What kind of command this is. */
	source: "extension" | "prompt" | "skill";
	/** Source metadata for the owning resource. */
	sourceInfo: SourceInfo;
}

/** Snapshot the server sends to each web client when it connects to the event stream. */
export interface WebSnapshotEvent {
	type: "web_snapshot";
	state: RpcSessionState;
	messages: AgentMessage[];
	cwd: string;
	version: string;
}

/** Emitted when an extension event handler throws. */
export interface ExtensionErrorEvent {
	type: "extension_error";
	extensionPath: string;
	event: string;
	error: string;
}

/**
 * Anything that can arrive on the `/api/events` stream: the initial snapshot,
 * agent/session events, command responses, and extension UI requests.
 */
export type WebServerEvent =
	| WebSnapshotEvent
	| JsonAgentSessionEvent
	| RpcResponse
	| RpcExtensionUIRequest
	| ExtensionErrorEvent;

export function isResponseEvent(event: WebServerEvent): event is RpcResponse {
	return event.type === "response";
}

export function isSnapshotEvent(event: WebServerEvent): event is WebSnapshotEvent {
	return event.type === "web_snapshot";
}

export function isExtensionUIRequest(event: WebServerEvent): event is RpcExtensionUIRequest {
	return event.type === "extension_ui_request";
}
