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
}

/** Anything the agent emits on stdout, parsed from one JSON line. */
export type RpcLine = { type?: string; id?: string; [key: string]: unknown };

export type RpcLineHandler = (line: RpcLine) => void;

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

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

	constructor(options: RpcProcessOptions) {
		this.options = options;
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
		this.child = child;
		child.stdout?.setEncoding("utf-8");
		child.stdout?.on("data", (chunk: string) => this.onData(chunk));
		child.on("exit", (code, signal) => {
			this.rejectAllPending(new Error(`pi --mode rpc exited (code ${code ?? "null"}, signal ${signal ?? "null"})`));
			this.exitHandler?.(code, signal);
		});
		child.on("error", (error) => {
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
		this.child?.stdin?.write(`${JSON.stringify(obj)}\n`);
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
				continue;
			}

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
}
