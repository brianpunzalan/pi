# Changelog

All notable changes to `@earendil-works/pi-web-server` are documented here.

## [Unreleased]

### Added

- Initial release: the `pi-web` server. Spawns `pi --mode rpc` and bridges it to
  the browser over HTTP/SSE, serving `@earendil-works/pi-web-client`. Supports
  `--port`, `--host`, `--no-open`, forwarding of agent options, an initial
  prompt, and per-run bearer-token auth.
