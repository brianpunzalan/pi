# Changelog

All notable changes to `@earendil-works/pi-web-ui` are documented here.

## [Unreleased]

### Added

- Initial release: React UI component library for driving the coding agent from
  a browser. Includes `ChatApp`, `WebAgentClient`, the `useAgentSession` hook,
  streaming transcript with tool/diff/reasoning rendering, a model picker, and
  extension dialog/toast support. Owns the web wire protocol (`WebServerEvent`,
  `WebSnapshotEvent`, `RpcSlashCommand`).

### Notes

- This package is now a pure component library. The bundled browser app moved to
  `@earendil-works/pi-web-client`, and the HTTP/SSE server moved to
  `@earendil-works/pi-web-server`.
