#!/usr/bin/env node
/**
 * CLI entry point for the pi web server (`pi-web`).
 *
 * Spawns the coding agent in RPC mode (`pi --mode rpc`) and serves the
 * @earendil-works/pi-web-client app, bridging the browser to the agent over
 * HTTP/SSE on the same origin.
 *
 * Server flags (`--port`, `--host`, `--no-open`) are consumed here; every other
 * flag is forwarded to the agent, and a trailing message is sent as the first
 * prompt.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "@earendil-works/pi-coding-agent";
import chalk from "chalk";
import { runWebServer } from "./web-server.ts";

process.title = "pi-web";

/** Resolve an installed package file to an absolute path (layout-independent). */
function resolvePackageFile(specifier: string): string {
	return fileURLToPath(import.meta.resolve(specifier));
}

function resolveCliPath(): string {
	if (process.env.PI_CLI_PATH) return process.env.PI_CLI_PATH;
	// The "." export resolves to dist/index.js; the CLI bin is its sibling dist/cli.js.
	return join(dirname(resolvePackageFile("@earendil-works/pi-coding-agent")), "cli.js");
}

function resolveWebRoot(): string {
	if (process.env.PI_WEB_ROOT) return process.env.PI_WEB_ROOT;
	return join(dirname(resolvePackageFile("@earendil-works/pi-web-client/package.json")), "dist");
}

function printHelp(): void {
	console.log(`pi-web — serve the pi coding agent in your browser

Usage: pi-web [server options] [agent options] [initial message]

Server options:
  --port <n>     Port to listen on (default: 3141, probing upward)
  --host <h>     Host to bind (default: 127.0.0.1)
  --no-open      Do not open the system browser
  -h, --help     Show this help

Any other options (e.g. --model, --session, --continue) are forwarded to the
agent (pi --mode rpc). A trailing message is sent as the first prompt.

Environment:
  PI_CLI_PATH    Override the path to the agent CLI (dist/cli.js)
  PI_WEB_ROOT    Override the path to the web client build directory`);
}

function main(): void {
	const argv = process.argv.slice(2);
	const rest: string[] = [];
	let port: number | undefined;
	let host: string | undefined;
	let open = true;

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--port" && i + 1 < argv.length) {
			const value = Number(argv[++i]);
			if (!Number.isInteger(value) || value < 0 || value > 65535) {
				console.error(chalk.red(`Invalid --port value: ${argv[i]}`));
				process.exit(1);
			}
			port = value;
		} else if (arg === "--host" && i + 1 < argv.length) {
			host = argv[++i];
		} else if (arg === "--no-open") {
			open = false;
		} else if (arg === "--help" || arg === "-h") {
			printHelp();
			process.exit(0);
		} else {
			rest.push(arg);
		}
	}

	const parsed = parseArgs(rest);
	if (parsed.fileArgs.length > 0) {
		console.warn(chalk.yellow("@file arguments are not supported by pi-web; ignoring them."));
	}
	const initialMessage = parsed.messages.length > 0 ? parsed.messages.join("\n") : undefined;
	// Forward agent flags as-is; drop @file args (RPC mode rejects them).
	const agentArgs = rest.filter((arg) => !arg.startsWith("@"));

	let cliPath: string;
	let webRoot: string;
	try {
		cliPath = resolveCliPath();
		webRoot = resolveWebRoot();
	} catch (error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(chalk.red(`Failed to locate packages: ${message}`));
		process.exit(1);
	}

	void runWebServer({
		cliPath,
		webRoot,
		cwd: process.cwd(),
		agentArgs,
		port,
		host,
		open,
		initialMessage,
	});
}

main();
