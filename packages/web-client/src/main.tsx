/**
 * Entry point for the pi web client app.
 *
 * `@earendil-works/pi-web-server` hands the browser a per-run bearer token in
 * the page URL (`/?token=...`). We read it, hand it to {@link ChatApp}, then
 * strip it from the visible address bar.
 */

import { ChatApp } from "@earendil-works/pi-web-ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

function readToken(): string {
	const params = new URLSearchParams(window.location.search);
	return params.get("token") ?? "";
}

function mount() {
	const container = document.getElementById("root");
	if (!container) throw new Error("Missing #root element");
	const token = readToken();
	const root = createRoot(container);

	if (!token) {
		root.render(
			<div className="fatal">
				<h1>Missing token</h1>
				<p>Open the URL printed by the web server (it includes a one-time access token).</p>
			</div>,
		);
		return;
	}

	// Keep the token out of the address bar / history once captured.
	window.history.replaceState(null, "", window.location.pathname);

	root.render(
		<StrictMode>
			<ChatApp token={token} />
		</StrictMode>,
	);
}

mount();
