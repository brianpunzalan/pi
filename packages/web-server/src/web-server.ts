/**
 * Web server: serves the bundled web client and bridges it to a `pi --mode rpc`
 * subprocess.
 *
 * Transport:
 * - Static assets (the built @earendil-works/pi-web-client app) are served over HTTP.
 * - `GET /api/events` is a Server-Sent Events stream carrying a `web_snapshot`
 *   on connect, then all agent events, RPC responses, and extension UI requests
 *   as JSON (one object per SSE message).
 * - `POST /api/command` accepts the same JSON objects as RPC mode stdin
 *   (RpcCommand or extension_ui_response). Command responses are delivered over
 *   the event stream, correlated by command `id`.
 *
 * All /api routes require the per-run bearer token printed at startup.
 */

import { spawn } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { ImageContent } from "@earendil-works/pi-ai";
import { type RpcSessionState, VERSION } from "@earendil-works/pi-coding-agent";
import { Logger, type LogLevel } from "./logger.ts";
import { RpcProcess } from "./rpc-process.ts";

/** Snapshot sent to each web client when it connects to the event stream. */
interface WebSnapshotEvent {
	type: "web_snapshot";
	state: RpcSessionState;
	messages: AgentMessage[];
	cwd: string;
	version: string;
}

export interface WebServerOptions {
	/** Path to the coding-agent CLI entry (`pi` -> dist/cli.js). */
	cliPath: string;
	/** Directory of the built web client (contains index.html). */
	webRoot: string;
	/** Working directory for the spawned agent. */
	cwd: string;
	/** Extra args forwarded to `pi --mode rpc` (model, session, extensions, ...). */
	agentArgs?: string[];
	/** Port to listen on. When not given, starts at 3141 and probes upward. */
	port?: number;
	/** Host to bind. Defaults to 127.0.0.1; anything else exposes the agent to the network. */
	host?: string;
	/** Open the system browser after startup (default: true). */
	open?: boolean;
	/** Optional prompt to submit once the agent is ready. */
	initialMessage?: string;
	initialImages?: ImageContent[];
	/** Logger for terminal output. When omitted, one is created from {@link logLevel}. */
	logger?: Logger;
	/** Minimum log level for the default logger (default: "info"). */
	logLevel?: LogLevel;
}

/** A connected SSE client. Live frames are queued until the snapshot is sent. */
interface SseClient {
	res: http.ServerResponse;
	ready: boolean;
	queue: string[];
}

const DEFAULT_PORT = 3141;
const PORT_PROBE_ATTEMPTS = 20;
const MAX_BODY_BYTES = 64 * 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".ico": "image/x-icon",
	".woff2": "font/woff2",
};

function tokensMatch(provided: string, expected: string): boolean {
	const a = crypto.createHash("sha256").update(provided).digest();
	const b = crypto.createHash("sha256").update(expected).digest();
	return crypto.timingSafeEqual(a, b);
}

function openInBrowser(url: string, logger: Logger): void {
	const opener =
		process.platform === "darwin"
			? { command: "open", args: [url] }
			: process.platform === "win32"
				? { command: "cmd", args: ["/c", "start", "", url] }
				: { command: "xdg-open", args: [url] };
	logger.debug(`Opening browser: ${opener.command} ${url}`);
	try {
		const child = spawn(opener.command, opener.args, { stdio: "ignore", detached: true });
		child.on("error", (error) => {
			throw error;
		});
		child.unref();
	} catch (error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		logger.error(`Failed to open browser with ${opener.command}: ${message}`);
	}
}

function readBody(req: http.IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_BODY_BYTES) {
				reject(new Error("Request body too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
		req.on("error", reject);
	});
}

function listen(server: http.Server, host: string, port: number, probe: boolean): Promise<number> {
	return new Promise((resolve, reject) => {
		let attempt = 0;
		const tryListen = (candidate: number) => {
			const onError = (err: NodeJS.ErrnoException) => {
				server.off("listening", onListening);
				if (err.code === "EADDRINUSE" && probe && attempt < PORT_PROBE_ATTEMPTS) {
					attempt++;
					tryListen(candidate + 1);
				} else {
					reject(err);
				}
			};
			const onListening = () => {
				server.off("error", onError);
				resolve(candidate);
			};
			server.once("error", onError);
			server.once("listening", onListening);
			server.listen(candidate, host);
		};
		tryListen(port);
	});
}

/**
 * Run the web server: start the HTTP server, spawn `pi --mode rpc`, and bridge
 * browser clients to it. Resolves never (runs until a signal or agent exit).
 */
export async function runWebServer(options: WebServerOptions): Promise<never> {
	const { cliPath, webRoot, cwd } = options;
	const logger = options.logger ?? new Logger(options.logLevel);
	if (!fs.existsSync(path.join(webRoot, "index.html"))) {
		logger.error(
			`Web client assets not found at ${webRoot}. Build the web-client package first (npm run build from the repo root).`,
		);
		process.exit(1);
	}

	const host = options.host ?? "127.0.0.1";
	const token = crypto.randomBytes(16).toString("hex");
	const clients = new Set<SseClient>();
	let shuttingDown = false;

	const rpc = new RpcProcess({ cliPath, cwd, args: options.agentArgs, logger });

	const broadcast = (obj: object): void => {
		const type = "type" in obj ? String(obj.type) : "object";
		logger.debug(`broadcast to ${clients.size} client(s): ${type}`);
		const frame = `data: ${JSON.stringify(obj)}\n\n`;
		for (const client of clients) {
			if (client.res.writableEnded || client.res.destroyed) {
				clients.delete(client);
				continue;
			}
			if (client.ready) {
				client.res.write(frame);
			} else {
				client.queue.push(frame);
			}
		}
	};

	async function shutdown(exitCode = 0): Promise<never> {
		if (shuttingDown) {
			process.exit(exitCode);
		}
		shuttingDown = true;
		rpc.dispose();
		for (const client of clients) {
			client.res.end();
		}
		clients.clear();
		server.close();
		process.exit(exitCode);
	}

	rpc.onExit((code, signal) => {
		if (shuttingDown) return;
		logger.error(`Agent process exited (code ${code ?? "null"}, signal ${signal ?? "null"}). Shutting down.`);
		void shutdown(code && code !== 0 ? code : 0);
	});
	rpc.onLine((line) => broadcast(line));
	rpc.start();

	const isAuthorized = (req: http.IncomingMessage, url: URL): boolean => {
		const header = req.headers.authorization;
		const bearer = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
		const provided = bearer ?? url.searchParams.get("token") ?? "";
		return provided.length > 0 && tokensMatch(provided, token);
	};

	const serveStatic = (res: http.ServerResponse, pathname: string): void => {
		const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
		const filePath = path.normalize(path.join(webRoot, relative));
		if (!filePath.startsWith(path.normalize(webRoot) + path.sep) && filePath !== path.normalize(webRoot)) {
			res.writeHead(403).end("Forbidden");
			return;
		}
		if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
			res.writeHead(404).end("Not found");
			return;
		}
		res.writeHead(200, {
			"Content-Type": CONTENT_TYPES[path.extname(filePath)] ?? "application/octet-stream",
			"Cache-Control": "no-cache",
		});
		res.end(fs.readFileSync(filePath));
	};

	const sendSnapshot = async (client: SseClient): Promise<void> => {
		const [stateResponse, messagesResponse] = await Promise.all([
			rpc.request({ type: "get_state" }),
			rpc.request({ type: "get_messages" }),
		]);
		if (stateResponse.success === false) {
			throw new Error(String(stateResponse.error ?? "get_state failed"));
		}
		if (messagesResponse.success === false) {
			throw new Error(String(messagesResponse.error ?? "get_messages failed"));
		}
		const snapshot: WebSnapshotEvent = {
			type: "web_snapshot",
			state: stateResponse.data as RpcSessionState,
			messages: (messagesResponse.data as { messages: AgentMessage[] }).messages,
			cwd,
			version: VERSION,
		};
		const { res } = client;
		if (res.writableEnded) return;
		res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
		// Flush live frames that arrived during the snapshot fetch, in order.
		client.ready = true;
		for (const frame of client.queue) {
			if (!res.writableEnded) res.write(frame);
		}
		client.queue = [];
	};

	const handleEventStream = (req: http.IncomingMessage, res: http.ServerResponse): void => {
		res.writeHead(200, {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		});
		req.socket.setTimeout(0);
		const client: SseClient = { res, ready: false, queue: [] };
		clients.add(client);
		logger.debug(`SSE client connected (${clients.size} total)`);
		req.on("close", () => {
			clients.delete(client);
			logger.debug(`SSE client disconnected (${clients.size} remaining)`);
		});
		void sendSnapshot(client).catch((error: unknown) => {
			const message = error instanceof Error ? error.message : String(error);
			logger.warning(`Failed to build session snapshot: ${message}`);
			clients.delete(client);
			if (!res.writableEnded) res.end();
		});
	};

	const handleCommandRequest = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(await readBody(req));
		} catch (parseError: unknown) {
			const message = parseError instanceof Error ? parseError.message : String(parseError);
			logger.warning(`Failed to parse command body: ${message}`);
			res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
			res.end(JSON.stringify({ accepted: false, error: `Failed to parse command: ${message}` }));
			return;
		}

		// Both RpcCommands and extension_ui_responses are forwarded verbatim to the
		// agent's stdin. Command responses come back on stdout and are broadcast.
		const isExtensionResponse =
			typeof parsed === "object" && parsed !== null && "type" in parsed && parsed.type === "extension_ui_response";
		const type =
			typeof parsed === "object" && parsed !== null && "type" in parsed ? String(parsed.type) : typeof parsed;
		logger.debug(`command received: ${type}`);
		rpc.send(parsed);
		res.writeHead(isExtensionResponse ? 200 : 202, { "Content-Type": "application/json; charset=utf-8" });
		res.end(JSON.stringify({ accepted: true }));
	};

	const server = http.createServer((req, res) => {
		const url = new URL(req.url ?? "/", `http://${req.headers.host ?? host}`);
		const pathname = url.pathname;

		if (pathname.startsWith("/api/")) {
			if (!isAuthorized(req, url)) {
				logger.warning(`Unauthorized request rejected: ${req.method} ${pathname}`);
				res.writeHead(401, { "Content-Type": "application/json; charset=utf-8" });
				res.end(JSON.stringify({ error: "Unauthorized" }));
				return;
			}
			if (req.method === "GET" && pathname === "/api/events") {
				handleEventStream(req, res);
				return;
			}
			if (req.method === "POST" && pathname === "/api/command") {
				void handleCommandRequest(req, res);
				return;
			}
			if (req.method === "GET" && pathname === "/api/health") {
				res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
				res.end(JSON.stringify({ ok: true, version: VERSION }));
				return;
			}
			res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
			res.end(JSON.stringify({ error: "Not found" }));
			return;
		}

		if (req.method !== "GET") {
			res.writeHead(405).end("Method not allowed");
			return;
		}
		serveStatic(res, pathname);
	});

	const heartbeat = setInterval(() => {
		for (const client of clients) {
			if (client.ready && !client.res.writableEnded) client.res.write(":hb\n\n");
		}
	}, 15000);
	heartbeat.unref();

	const registerSignalHandlers = (): void => {
		const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
		if (process.platform !== "win32") {
			signals.push("SIGHUP");
		}
		for (const signal of signals) {
			process.on(signal, () => {
				void shutdown(signal === "SIGINT" ? 0 : signal === "SIGHUP" ? 129 : 143);
			});
		}
	};

	const port = await listen(server, host, options.port ?? DEFAULT_PORT, options.port === undefined);
	registerSignalHandlers();

	const url = `http://${host}:${port}/?token=${token}`;
	logger.info(`pi web listening on ${url}`);
	logger.info("Press Ctrl+C to stop.");

	if (options.open !== false) {
		openInBrowser(url, logger);
	}

	if (options.initialMessage) {
		rpc.send({ type: "prompt", message: options.initialMessage, images: options.initialImages });
	}

	// Keep the process alive until a signal or the agent exits.
	return new Promise(() => {});
}
