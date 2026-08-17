# Changelog

All notable changes to `@earendil-works/pi-web-server` are documented here.

## [Unreleased]

### Added

- Leveled terminal logging (DEBUG/INFO/WARNING/ERROR) for the `pi-web` server,
  configurable via `--log-level` or `PI_WEB_LOG_LEVEL` (default: `info`). Logs
  go to stderr and include timestamps; RPC wire traffic (commands, streamed LLM
  events, tool calls, agent turn boundaries, API retries) is logged as it flows
  through the bridge.
- Initial release: the `pi-web` server. Spawns `pi --mode rpc` and bridges it to
  the browser over HTTP/SSE, serving `@earendil-works/pi-web-client`. Supports
  `--port`, `--host`, `--no-open`, forwarding of agent options, an initial
  prompt, and per-run bearer-token auth.
