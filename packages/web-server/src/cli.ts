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

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "@earendil-works/pi-coding-agent";
import { Logger, parseLogLevel } from "./logger.ts";
import { runWebServer } from "./web-server.ts";

process.title = "pi-web";

// Create a require function that works in ESM and is compatible with tsx.
const requireForResolution = createRequire(import.meta.url);

/**
 * Find the root directory of an installed package by searching for its package.json.
 * This works reliably in both Node.js and tsx environments.
 */
function findPackageRoot(packageName: string): string {
	// First try: use require.resolve to find the main entry, then go up to package root
	try {
		const mainEntry = requireForResolution.resolve(packageName, { paths: [process.cwd()] });
		// Walk up from the resolved file to find package.json
		let current = fileURLToPath(new URL(mainEntry));
		// If it's a directory (e.g., resolved to index.js inside it), use it directly
		if (mainEntry.endsWith("/") || mainEntry.endsWith("index.js") || mainEntry.endsWith("index.mjs")) {
			current = dirname(current);
		}
		while (current !== dirname(current)) {
			const packageJsonPath = join(current, "package.json");
			try {
				// Verify this is the right package by checking its name
				const pkg = JSON.parse(requireForResolution("fs").readFileSync(packageJsonPath, "utf-8"));
				if (pkg.name === packageName) {
					return current;
				}
			} catch {
				// Not the right package.json or can't read it
			}
			current = dirname(current);
		}
	} catch {
		// Fall through to manual search
	}

	// Second try: manual search from cwd
	let searchDir = process.cwd();
	while (searchDir !== dirname(searchDir)) {
		const packageJsonPath = join(searchDir, "node_modules", packageName, "package.json");
		try {
			const fs = requireForResolution("fs");
			const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
			if (pkg.name === packageName) {
				return dirname(packageJsonPath);
			}
		} catch {
			// Continue searching
		}
		searchDir = dirname(searchDir);
	}

	throw new Error(`Could not find package root for: ${packageName}`);
}

/** Resolve an installed package file to an absolute path (layout-independent). */
function resolvePackageFile(specifier: string): string {
	// Find the package root directory reliably across Node.js and tsx environments.
	const packageRoot = findPackageRoot(specifier);
	return join(packageRoot, "package.json");
}

function resolveCliPath(): string {
	if (process.env.PI_CLI_PATH) return process.env.PI_CLI_PATH;
	// The package.json is at the package root; the compiled CLI is at dist/cli.js.
	return join(dirname(resolvePackageFile("@earendil-works/pi-coding-agent")), "dist", "cli.js");
}

function resolveWebRoot(): string {
	if (process.env.PI_WEB_ROOT) return process.env.PI_WEB_ROOT;
	// The package.json is at the package root; the compiled web client is at dist/.
	return join(dirname(resolvePackageFile("@earendil-works/pi-web-client")), "dist");
}

function printHelp(): void {
	console.log(`pi-web — serve the pi coding agent in your browser

Usage: pi-web [server options] [agent options] [initial message]

Server options:
  --port <n>         Port to listen on (default: 3141, probing upward)
  --host <h>         Host to bind (default: 127.0.0.1)
  --no-open          Do not open the system browser
  --log-level <l>    Log verbosity: debug|info|warning|error (default: info)
  -h, --help         Show this help

Any other options (e.g. --model, --session, --continue) are forwarded to the
agent (pi --mode rpc). A trailing message is sent as the first prompt.

Environment:
  PI_CLI_PATH       Override the path to the agent CLI (dist/cli.js)
  PI_WEB_ROOT       Override the path to the web client build directory
  PI_WEB_LOG_LEVEL  Log verbosity (debug|info|warning|error)`);
}

function main(): void {
	const argv = process.argv.slice(2);
	const rest: string[] = [];
	let port: number | undefined;
	let host: string | undefined;
	let open = true;

	const logger = new Logger(parseLogLevel(process.env.PI_WEB_LOG_LEVEL) ?? "info");

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--port" && i + 1 < argv.length) {
			const value = Number(argv[++i]);
			if (!Number.isInteger(value) || value < 0 || value > 65535) {
				logger.error(`Invalid --port value: ${argv[i]}`);
				process.exit(1);
			}
			port = value;
		} else if (arg === "--host" && i + 1 < argv.length) {
			host = argv[++i];
		} else if (arg === "--log-level" && i + 1 < argv.length) {
			const value = argv[++i];
			const level = parseLogLevel(value);
			if (!level) {
				logger.error(`Invalid --log-level value: ${value} (expected debug|info|warning|error)`);
				process.exit(1);
			}
			logger.setLevel(level);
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
		logger.warning("@file arguments are not supported by pi-web; ignoring them.");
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
		logger.error(`Failed to locate packages: ${message}`);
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
		logger,
	});
}

main();
