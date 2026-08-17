# @earendil-works/pi-web-ui

React UI component library for the [pi](https://github.com/earendil-works/pi)
coding agent.

This package renders an agent chat in the browser — transcript, streaming
assistant output, tool calls and diffs, reasoning blocks, a model picker, and
extension-driven dialogs — and ships the browser client that talks to the agent.

It is a **pure UI library**. The two companion packages provide the runnable
pieces:

- **`@earendil-works/pi-web-client`** — the deployable browser app (a thin shell
  around `<ChatApp>`).
- **`@earendil-works/pi-web-server`** — a Node server that spawns
  `pi --mode rpc` and bridges it to the browser over HTTP/SSE.

## The wire protocol

The browser talks to `pi-web-server` over the same JSON protocol as the agent's
RPC mode:

- It subscribes to `GET /api/events` (Server-Sent Events) for the session
  snapshot, agent events, command responses, and extension UI requests.
- It POSTs commands to `POST /api/command`.

All `/api` routes require the per-run bearer token the server prints at startup
(passed in the page URL). The protocol types live in
[`src/lib/protocol.ts`](src/lib/protocol.ts) — this package is the single source
of truth for `WebServerEvent` / `WebSnapshotEvent`.

## Usage

```tsx
import { ChatApp } from "@earendil-works/pi-web-ui";

// `token` comes from the URL the server prints at startup.
// `baseUrl` defaults to the current origin.
<ChatApp token={token} />;
```

Lower-level building blocks (`WebAgentClient`, `useAgentSession`, `MessageList`,
`reduceSession`, ...) are exported for embedding a custom UI or building your own
web client.

## Build

```bash
npm run build   # tsc library build -> dist/lib
```

`build` consumes the sibling package `dist` type declarations.
