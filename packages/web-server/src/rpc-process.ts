/**
 * Spawns the coding agent in RPC mode (`pi --mode rpc`) and bridges its
 * newline-delimited JSON stdio:
 *
 * - {@link RpcProcess.send} writes a raw command object to the agent's stdin.
 * - {@link RpcProcess.onLine} subscribes to every JSON object the agent emits on
 *   stdout (agent events, command responses, extension UI requests).
 * - {@link RpcProcess.request} sends a command with a server-generated id and
 *   resolves with the correlated response. These server-initiated responses are
 *   NOT delivered to `onLine` subscribers, so they never leak to web clients.
 *
 * Browser commands are forwarded verbatim with `send`; their responses arrive on
 * stdout and are broadcast to clients, which correlate them by their own id.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { Logger } from "./logger.ts";

export interface RpcProcessOptions {
	/** Path to the coding-agent CLI entry (dist/cli.js). */
	cliPath: string;
	/** Working directory for the agent. */
	cwd: string;
	/** Extra args forwarded to `pi --mode rpc` (model, session, extensions, ...). */
	args?: string[];
	/** Environment overrides merged over the current process env. */
	env?: NodeJS.ProcessEnv;
	/** Timeout (ms) for server-initiated {@link RpcProcess.request} calls. */
	requestTimeoutMs?: number;
	/** Logger for terminal output (defaults to a new INFO-level logger). */
	logger?: Logger;
}

/** Anything the agent emits on stdout, parsed from one JSON line. */
export type RpcLine = { type?: string; id?: string; [key: string]: unknown };

export type RpcLineHandler = (line: RpcLine) => void;

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function truncate(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** First argument worth showing next to a tool name (path, command, pattern). */
function toolArgSummary(args: unknown): string {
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
	return typeof candidate === "string" ? truncate(candidate, 120) : "";
}

export class RpcProcess {
	private child: ChildProcess | null = null;
	private stdoutBuffer = "";
	private readonly lineHandlers = new Set<RpcLineHandler>();
	private readonly pending = new Map<
		string,
		{ resolve: (line: RpcLine) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
	>();
	private requestCounter = 0;
	private exitHandler?: (code: number | null, signal: NodeJS.Signals | null) => void;
	private disposed = false;
	private readonly options: RpcProcessOptions;
	private readonly logger: Logger;

	constructor(options: RpcProcessOptions) {
		this.options = options;
		this.logger = options.logger ?? new Logger();
	}

	/** Spawn the agent. Commands written before it finishes booting are buffered by the pipe. */
	start(): void {
		const { cliPath, cwd, args = [], env } = this.options;
		const child = spawn(process.execPath, [cliPath, "--mode", "rpc", ...args], {
			cwd,
			env: { ...process.env, ...env },
			// Inherit stderr so agent diagnostics surface; stdout carries the JSON protocol.
			stdio: ["pipe", "pipe", "inherit"],
		});
		this.logger.debug(
			`spawning agent: ${process.execPath} ${cliPath} --mode rpc${args.length > 0 ? ` ${args.join(" ")}` : ""}`,
		);
		this.child = child;
		child.stdout?.setEncoding("utf-8");
		child.stdout?.on("data", (chunk: string) => this.onData(chunk));
		child.on("exit", (code, signal) => {
			this.logger.debug(`agent exited (code ${code ?? "null"}, signal ${signal ?? "null"})`);
			this.rejectAllPending(new Error(`pi --mode rpc exited (code ${code ?? "null"}, signal ${signal ?? "null"})`));
			this.exitHandler?.(code, signal);
		});
		child.on("error", (error) => {
			this.logger.error(`Failed to spawn agent: ${error instanceof Error ? error.message : String(error)}`);
			this.rejectAllPending(error instanceof Error ? error : new Error(String(error)));
		});
	}

	/** Called when the agent process exits. */
	onExit(handler: (code: number | null, signal: NodeJS.Signals | null) => void): void {
		this.exitHandler = handler;
	}

	/** Subscribe to every JSON object emitted on stdout (excluding server request responses). */
	onLine(handler: RpcLineHandler): () => void {
		this.lineHandlers.add(handler);
		return () => this.lineHandlers.delete(handler);
	}

	/** Write a raw object to the agent's stdin as one JSON line. */
	send(obj: unknown): void {
		if (!this.child?.stdin) {
			this.logger.warning("Dropping command: agent process is not running");
			return;
		}
		this.logOutgoing(obj);
		this.child.stdin.write(`${JSON.stringify(obj)}\n`);
	}

	/**
	 * Send a command with a server-generated id and await the correlated response.
	 * The response is consumed internally and not broadcast to {@link onLine}.
	 */
	request<T extends RpcLine = RpcLine>(command: { type: string; [key: string]: unknown }): Promise<T> {
		const id = `srv-${++this.requestCounter}`;
		const timeoutMs = this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				this.logger.error(`RPC request "${command.type}" timed out after ${timeoutMs}ms`);
				reject(new Error(`RPC request "${command.type}" timed out after ${timeoutMs}ms`));
			}, timeoutMs);
			timer.unref?.();
			this.pending.set(id, { resolve: resolve as (line: RpcLine) => void, reject, timer });
			this.send({ ...command, id });
		});
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.logger.debug("Disposing RPC process");
		this.rejectAllPending(new Error("RPC process disposed"));
		this.lineHandlers.clear();
		const child = this.child;
		if (child) {
			child.stdin?.end();
			child.kill("SIGTERM");
		}
	}

	private onData(chunk: string): void {
		this.stdoutBuffer += chunk;
		let newlineIndex = this.stdoutBuffer.indexOf("\n");
		while (newlineIndex !== -1) {
			const rawLine = this.stdoutBuffer.slice(0, newlineIndex).trim();
			this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);
			newlineIndex = this.stdoutBuffer.indexOf("\n");
			if (!rawLine) continue;

			let line: RpcLine;
			try {
				line = JSON.parse(rawLine) as RpcLine;
			} catch {
				// Non-JSON lines (should not happen: rpc mode reserves stdout for the protocol).
				this.logger.warning("Discarding non-JSON line from agent stdout");
				continue;
			}

			this.logIncoming(line);

			// Resolve and swallow responses to server-initiated requests.
			if (line.type === "response" && typeof line.id === "string") {
				const waiter = this.pending.get(line.id);
				if (waiter) {
					this.pending.delete(line.id);
					clearTimeout(waiter.timer);
					waiter.resolve(line);
					continue;
				}
			}

			for (const handler of this.lineHandlers) {
				handler(line);
			}
		}
	}

	private rejectAllPending(error: Error): void {
		for (const waiter of this.pending.values()) {
			clearTimeout(waiter.timer);
			waiter.reject(error);
		}
		this.pending.clear();
	}

	// --- Wire traffic logging -------------------------------------------------

	/** Log a command written to the agent's stdin. */
	private logOutgoing(obj: unknown): void {
		const type = typeof obj === "object" && obj !== null && "type" in obj ? String(obj.type) : typeof obj;
		const id = typeof obj === "object" && obj !== null && "id" in obj ? String(obj.id) : undefined;
		let detail = "";
		if (
			(type === "prompt" || type === "steer") &&
			typeof obj === "object" &&
			obj !== null &&
			"message" in obj &&
			typeof obj.message === "string"
		) {
			detail = ` ${JSON.stringify(truncate(obj.message, 120))}`;
		}
		this.logger.debug(`→ agent: ${type}${id ? ` id=${id}` : ""}${detail}`);
	}

	/**
	 * Log a line from the agent's stdout. LLM activity surfaces as agent events:
	 * `message_*` carries the streamed assistant output, `tool_execution_*` the
	 * tool calls it triggers, and `auto_retry_start` a transient API failure.
	 */
	private logIncoming(line: RpcLine): void {
		switch (line.type) {
			case "agent_start":
				this.logger.info("Agent turn started");
				break;
			case "agent_end": {
				const count = Array.isArray(line.messages) ? line.messages.length : 0;
				const willRetry = line.willRetry === true;
				this.logger.info(`Agent turn finished (${count} messages${willRetry ? ", will retry" : ""})`);
				break;
			}
			case "message_start": {
				const role =
					typeof line.message === "object" && line.message !== null && "role" in line.message
						? String((line.message as { role?: unknown }).role)
						: "?";
				this.logger.debug(`← agent: message_start (${role})`);
				break;
			}
			case "message_update": {
				const inner =
					typeof line.assistantMessageEvent === "object" && line.assistantMessageEvent !== null
						? String((line.assistantMessageEvent as { type?: unknown }).type ?? "?")
						: "?";
				// Per-token deltas would flood the log; only surface lifecycle transitions.
				if (inner === "text_delta" || inner === "thinking_delta" || inner === "toolcall_delta") return;
				this.logger.debug(`← agent: message_update (${inner})`);
				break;
			}
			case "message_end":
				this.logger.debug("← agent: message_end");
				break;
			case "turn_start":
				this.logger.debug("← agent: turn_start");
				break;
			case "turn_end":
				this.logger.debug("← agent: turn_end");
				break;
			case "tool_execution_start": {
				const name = String(line.toolName ?? "?");
				const summary = toolArgSummary(line.args);
				this.logger.info(`Tool started: ${name}${summary ? ` (${summary})` : ""}`);
				break;
			}
			case "tool_execution_update":
				this.logger.debug(`← agent: tool_execution_update (${String(line.toolName ?? "?")})`);
				break;
			case "tool_execution_end": {
				const name = String(line.toolName ?? "?");
				this.logger.info(`Tool finished: ${name}${line.isError === true ? " (error)" : ""}`);
				break;
			}
			case "auto_retry_start": {
				const errorMessage =
					typeof line.errorMessage === "string" ? line.errorMessage : String(line.errorMessage ?? "");
				this.logger.warning(
					`Agent hit a transient API error and will retry (attempt ${String(line.attempt ?? "?")}/${String(line.maxAttempts ?? "?")}): ${errorMessage}`,
				);
				break;
			}
			case "response": {
				const command = String(line.command ?? "?");
				const id = typeof line.id === "string" ? line.id : undefined;
				if (line.success === false) {
					const error = typeof line.error === "string" ? line.error : String(line.error ?? "unknown error");
					this.logger.warning(`Command failed: ${command}${id ? ` id=${id}` : ""} — ${error}`);
				} else {
					this.logger.debug(`← agent: response ${command}${id ? ` id=${id}` : ""}`);
				}
				break;
			}
			case "extension_ui_request": {
				const method = String(line.method ?? "?");
				const id = typeof line.id === "string" ? line.id : undefined;
				this.logger.info(`Extension UI request: ${method}${id ? ` id=${id}` : ""}`);
				break;
			}
			default:
				this.logger.debug(`← agent: ${line.type ?? "non-event object"}`);
		}
	}
}
