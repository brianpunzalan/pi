/**
 * @earendil-works/pi-web-server
 *
 * Node HTTP/SSE server that spawns `pi --mode rpc` and bridges it to the browser
 * client (`@earendil-works/pi-web-client`). Exposed for programmatic embedding;
 * the `pi-web` bin in src/cli.ts is the usual entry point.
 */

export { Logger, type LogLevel, parseLogLevel } from "./logger.ts";
export { type RpcLine, type RpcLineHandler, RpcProcess, type RpcProcessOptions } from "./rpc-process.ts";
export { runWebServer, type WebServerOptions } from "./web-server.ts";
