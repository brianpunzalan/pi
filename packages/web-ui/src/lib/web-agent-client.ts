/**
 * Browser-side client for the pi web server.
 *
 * Mirrors the Node {@link import("@earendil-works/pi-coding-agent").RpcClient}
 * API, but talks to the HTTP/SSE transport served by
 * `@earendil-works/pi-web-server`:
 * - subscribes to `/api/events` (Server-Sent Events) for the snapshot, agent
 *   events, responses, and extension UI requests;
 * - POSTs commands to `/api/command`.
 *
 * Commands are acknowledged over the event stream, correlated by a generated
 * `id`. Fire-and-forget transport failures reject the corresponding promise.
 */

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import type { ImageContent, Model } from "@earendil-works/pi-ai";
import type {
	RpcCommand,
	RpcExtensionUIResponse,
	RpcResponse,
	RpcSessionState,
	RpcSlashCommand,
	WebServerEvent,
} from "./protocol.ts";

export type ConnectionStatus = "connecting" | "open" | "closed";

export interface WebAgentClientOptions {
	/** Bearer token printed by the web server at startup. Read from the page URL. */
	token: string;
	/** Base URL of the server. Defaults to the current origin. */
	baseUrl?: string;
	/** Called for every event received on the stream (including responses). */
	onEvent: (event: WebServerEvent) => void;
	/** Called whenever the SSE connection state changes. */
	onStatusChange?: (status: ConnectionStatus) => void;
}

/** Distributive Omit so command unions keep their per-variant fields. */
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

/** A command without the correlation id (the client assigns it). */
type CommandBody = DistributiveOmit<RpcCommand, "id">;

/** Extract the response variant for a given command type. */
type ResponseFor<C extends RpcCommand["type"]> = Extract<RpcResponse, { command: C }>;

let counter = 0;
function nextId(): string {
	counter += 1;
	const random =
		typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID()
			: Math.random().toString(36).slice(2);
	return `web-${counter}-${random}`;
}

export class WebAgentClient {
	private readonly token: string;
	private readonly baseUrl: string;
	private readonly onEvent: (event: WebServerEvent) => void;
	private readonly onStatusChange?: (status: ConnectionStatus) => void;
	private source: EventSource | null = null;
	private closed = false;
	private readonly pending = new Map<
		string,
		{ resolve: (response: RpcResponse) => void; reject: (error: Error) => void }
	>();

	constructor(options: WebAgentClientOptions) {
		this.token = options.token;
		this.baseUrl = options.baseUrl ?? "";
		this.onEvent = options.onEvent;
		this.onStatusChange = options.onStatusChange;
	}

	/** Open the SSE connection. The browser auto-reconnects on transient drops. */
	connect(): void {
		if (this.source || this.closed) return;
		this.onStatusChange?.("connecting");
		const url = `${this.baseUrl}/api/events?token=${encodeURIComponent(this.token)}`;
		const source = new EventSource(url);
		this.source = source;

		source.onopen = () => this.onStatusChange?.("open");
		source.onerror = () => {
			// EventSource transitions to CONNECTING and retries on its own; surface
			// the in-between state instead of treating it as a hard failure.
			this.onStatusChange?.(this.closed ? "closed" : "connecting");
		};
		source.onmessage = (message) => {
			let event: WebServerEvent;
			try {
				event = JSON.parse(message.data) as WebServerEvent;
			} catch {
				return;
			}
			if (event.type === "response" && event.id) {
				const waiter = this.pending.get(event.id);
				if (waiter) {
					this.pending.delete(event.id);
					waiter.resolve(event);
				}
			}
			this.onEvent(event);
		};
	}

	/** Close the connection and reject any in-flight requests. */
	close(): void {
		this.closed = true;
		this.source?.close();
		this.source = null;
		this.onStatusChange?.("closed");
		for (const waiter of this.pending.values()) {
			waiter.reject(new Error("Connection closed"));
		}
		this.pending.clear();
	}

	private async post(body: object): Promise<void> {
		const response = await fetch(`${this.baseUrl}/api/command`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${this.token}`,
			},
			body: JSON.stringify(body),
		});
		if (!response.ok && response.status !== 202) {
			const text = await response.text().catch(() => "");
			throw new Error(`Command failed (${response.status}): ${text || response.statusText}`);
		}
	}

	/**
	 * Send a command and resolve with the correlated response. Commands whose
	 * server response is asynchronous (e.g. `prompt`) resolve once acknowledged.
	 */
	async send<C extends CommandBody>(command: C): Promise<ResponseFor<C["type"]>> {
		const id = nextId();
		return new Promise<ResponseFor<C["type"]>>((resolve, reject) => {
			this.pending.set(id, {
				resolve: (response) => {
					if (response.success === false) {
						reject(new Error(response.error));
					} else {
						resolve(response as ResponseFor<C["type"]>);
					}
				},
				reject,
			});
			this.post({ ...command, id }).catch((error: unknown) => {
				this.pending.delete(id);
				reject(error instanceof Error ? error : new Error(String(error)));
			});
		});
	}

	/** Answer an extension UI request (select/confirm/input/editor). */
	async respondExtensionUI(response: RpcExtensionUIResponse): Promise<void> {
		await this.post(response);
	}

	// --- Convenience wrappers -------------------------------------------------

	async prompt(message: string, images?: ImageContent[]): Promise<void> {
		await this.send({ type: "prompt", message, images });
	}

	async steer(message: string, images?: ImageContent[]): Promise<void> {
		await this.send({ type: "steer", message, images });
	}

	async abort(): Promise<void> {
		await this.send({ type: "abort" });
	}

	async newSession(): Promise<void> {
		await this.send({ type: "new_session" });
	}

	async compact(customInstructions?: string): Promise<void> {
		await this.send({ type: "compact", customInstructions });
	}

	async setModel(model: Model<any>): Promise<void> {
		await this.send({ type: "set_model", provider: model.provider, modelId: model.id });
	}

	async setThinkingLevel(level: ThinkingLevel): Promise<void> {
		await this.send({ type: "set_thinking_level", level });
	}

	async cycleThinkingLevel(): Promise<void> {
		await this.send({ type: "cycle_thinking_level" });
	}

	async getState(): Promise<RpcSessionState> {
		const response = await this.send({ type: "get_state" });
		return response.data;
	}

	async getAvailableModels(): Promise<Model<any>[]> {
		const response = await this.send({ type: "get_available_models" });
		return response.data.models;
	}

	async getCommands(): Promise<RpcSlashCommand[]> {
		const response = await this.send({ type: "get_commands" });
		return response.data.commands;
	}
}
