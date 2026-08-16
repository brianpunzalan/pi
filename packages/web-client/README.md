# @earendil-works/pi-web-client

The deployable browser app for the [pi](https://github.com/earendil-works/pi)
coding agent.

It is a thin shell around `<ChatApp>` from
[`@earendil-works/pi-web-ui`](../web-ui): it reads the one-time bearer token from
the page URL and connects to the server's HTTP/SSE endpoints (same origin).

This bundle is served by
[`@earendil-works/pi-web-server`](../web-server) — run `pi-web` to start the
server, which serves this app and bridges it to a `pi --mode rpc` subprocess.

## Build

```bash
npm run build   # esbuild bundle -> dist (main.js, app.css, index.html)
```

The build resolves `@earendil-works/pi-web-ui` from `node_modules`, so that
package must be built first.
