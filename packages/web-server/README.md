# @earendil-works/pi-web-server

Web server for the [pi](https://github.com/earendil-works/pi) coding agent.

It spawns the agent as a subprocess (`pi --mode rpc`) and bridges it to the
browser over HTTP/SSE, serving the [`@earendil-works/pi-web-client`](../web-client)
app on the same origin. The agent runs in its own process — this server only
speaks the JSON RPC wire protocol, so it stays decoupled from the agent
internals.

## Usage

```bash
pi-web                       # open the browser at http://127.0.0.1:3141
pi-web --port 8080           # choose a port
pi-web --no-open             # do not open the browser
pi-web --log-level debug     # verbose terminal logging
pi-web --model anthropic/... # forward agent options to `pi --mode rpc`
pi-web "fix the failing test" # send an initial prompt
```

Server options (`--port`, `--host`, `--no-open`, `--log-level`) are consumed
by the server. Every other option is forwarded to the agent. A trailing message
is submitted as the first prompt.

## Logging

pi-web writes timestamped, leveled logs (DEBUG, INFO, WARNING, ERROR) to the
terminal it was started from (stderr). The minimum level is configured with
`--log-level` or the `PI_WEB_LOG_LEVEL` environment variable; the default is
`info`, which shows startup, warning, and error messages. `debug` additionally
reports the RPC wire traffic (commands sent to the agent, streamed LLM events,
SSE client connects/disconnects, and broadcasts). Tool executions, agent turn
boundaries, extension UI requests, and transient API errors are reported at
`info`/`warning` regardless.

## How it works

```
browser ──HTTP/SSE──▶ pi-web (this) ──stdio JSON-RPC──▶ pi --mode rpc
```

- `GET /api/events` — Server-Sent Events: a `web_snapshot` on connect (rebuilt
  from the agent's `get_state` + `get_messages`), then all agent events,
  command responses, and extension UI requests.
- `POST /api/command` — RpcCommands and extension UI responses, forwarded to the
  agent's stdin. Responses arrive on the event stream, correlated by `id`.

All `/api` routes require the per-run bearer token printed at startup (passed in
the page URL).

## Environment

- `PI_CLI_PATH` — override the resolved path to the agent CLI (`dist/cli.js`).
- `PI_WEB_ROOT` — override the resolved path to the web client build directory.
- `PI_WEB_LOG_LEVEL` — log verbosity: `debug`, `info`, `warning`, or `error`.

## Programmatic use

```ts
import { runWebServer } from "@earendil-works/pi-web-server";

await runWebServer({ cliPath, webRoot, cwd: process.cwd() });
```

The `runWebServer` options accept `logLevel` (default `"info"`) or a custom
`logger` instance from `@earendil-works/pi-web-server` to redirect terminal
output.
