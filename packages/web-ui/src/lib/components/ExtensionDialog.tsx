/**
 * Renders the head of the blocking extension-UI request queue as a modal and
 * sends the user's answer back over the protocol.
 */

import { useEffect, useState } from "react";
import type { RpcExtensionUIResponse } from "../protocol.ts";
import type { BlockingExtensionRequest } from "../hooks/use-agent-session.ts";

export interface ExtensionDialogProps {
	request: BlockingExtensionRequest | null;
	onResolve: (response: RpcExtensionUIResponse) => void;
}

export function ExtensionDialog({ request, onResolve }: ExtensionDialogProps) {
	const [text, setText] = useState("");

	useEffect(() => {
		setText(request && request.method === "editor" ? (request.prefill ?? "") : "");
	}, [request]);

	if (!request) return null;

	const cancel = () => onResolve({ type: "extension_ui_response", id: request.id, cancelled: true });

	return (
		<div className="overlay" onClick={cancel} onKeyDown={(event) => event.key === "Escape" && cancel()} role="presentation">
			<div className="dialog ext-dialog" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal>
				<div className="dialog-title">{request.title}</div>

				{request.method === "select" && (
					<div className="ext-options">
						{request.options.map((option) => (
							<button
								type="button"
								key={option}
								className="ext-option"
								onClick={() => onResolve({ type: "extension_ui_response", id: request.id, value: option })}
							>
								{option}
							</button>
						))}
					</div>
				)}

				{request.method === "confirm" && (
					<>
						<div className="dialog-message">{request.message}</div>
						<div className="dialog-actions">
							<button
								type="button"
								className="btn"
								onClick={() => onResolve({ type: "extension_ui_response", id: request.id, confirmed: false })}
							>
								Cancel
							</button>
							<button
								type="button"
								className="btn btn-primary"
								onClick={() => onResolve({ type: "extension_ui_response", id: request.id, confirmed: true })}
							>
								Confirm
							</button>
						</div>
					</>
				)}

				{(request.method === "input" || request.method === "editor") && (
					<>
						{request.method === "input" ? (
							<input
								type="text"
								className="dialog-search"
								autoFocus
								placeholder={request.placeholder}
								value={text}
								onChange={(event) => setText(event.target.value)}
								onKeyDown={(event) => {
									if (event.key === "Enter") {
										onResolve({ type: "extension_ui_response", id: request.id, value: text });
									}
								}}
							/>
						) : (
							<textarea
								className="dialog-textarea"
								autoFocus
								value={text}
								onChange={(event) => setText(event.target.value)}
							/>
						)}
						<div className="dialog-actions">
							<button type="button" className="btn" onClick={cancel}>
								Cancel
							</button>
							<button
								type="button"
								className="btn btn-primary"
								onClick={() => onResolve({ type: "extension_ui_response", id: request.id, value: text })}
							>
								Submit
							</button>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
