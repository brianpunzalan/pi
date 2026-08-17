/**
 * Terminal logger for pi-web.
 *
 * Four severity levels, DEBUG < INFO < WARNING < ERROR. A threshold is fixed at
 * construction (or via {@link Logger.setLevel}); only messages at or above it
 * are emitted. Everything goes to stderr so stdout stays clean for piping and
 * agent diagnostics (which inherit stderr) interleave in order.
 */

import chalk from "chalk";

export type LogLevel = "debug" | "info" | "warning" | "error";

const SEVERITY: Record<LogLevel, number> = {
	debug: 10,
	info: 20,
	warning: 30,
	error: 40,
};

const COLORS: Record<LogLevel, (text: string) => string> = {
	debug: (text) => chalk.gray(text),
	info: (text) => chalk.cyan(text),
	warning: (text) => chalk.yellow(text),
	error: (text) => chalk.red(text),
};

/** Parse a user-supplied level string, accepting "warn" as an alias. */
export function parseLogLevel(value: string | undefined): LogLevel | undefined {
	if (!value) return undefined;
	switch (value.trim().toLowerCase()) {
		case "debug":
			return "debug";
		case "info":
			return "info";
		case "warn":
		case "warning":
			return "warning";
		case "error":
			return "error";
		default:
			return undefined;
	}
}

function timestamp(): string {
	const now = new Date();
	const pad = (value: number, width = 2) => String(value).padStart(width, "0");
	return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
}

export class Logger {
	private level: LogLevel;

	constructor(level: LogLevel = "info") {
		this.level = level;
	}

	/** Change the minimum emitted level at runtime. */
	setLevel(level: LogLevel): void {
		this.level = level;
	}

	debug(message: string, ...args: unknown[]): void {
		this.log("debug", message, args);
	}

	info(message: string, ...args: unknown[]): void {
		this.log("info", message, args);
	}

	warning(message: string, ...args: unknown[]): void {
		this.log("warning", message, args);
	}

	error(message: string, ...args: unknown[]): void {
		this.log("error", message, args);
	}

	private log(level: LogLevel, message: string, args: unknown[]): void {
		if (SEVERITY[level] < SEVERITY[this.level]) return;
		const label = COLORS[level](level.toUpperCase().padEnd(7));
		if (args.length === 0) {
			console.error(`${timestamp()} ${label} ${message}`);
		} else {
			console.error(`${timestamp()} ${label} ${message}`, ...args);
		}
	}
}
