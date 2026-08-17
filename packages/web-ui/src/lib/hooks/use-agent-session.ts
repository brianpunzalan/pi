/**
 * React hook owning a {@link WebAgentClient}, the reduced session state, and the
 * extension-UI side channels (dialogs, toasts, window title, editor injection).
 */

import type { ImageContent, Model } from "@earendil-works/pi-ai";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { RpcExtensionUIRequest, RpcExtensionUIResponse, WebServerEvent } from "../protocol.ts";
import { initialSessionState, reduceSession, type SessionUiState } from "../session-state.ts";
import { type ConnectionStatus, WebAgentClient } from "../web-agent-client.ts";

/** Extension request that blocks on a user answer. */
export type BlockingExtensionRequest = Extract<
	RpcExtensionUIRequest,
	{ method: "select" | "confirm" | "input" | "editor" }
>;

export interface Toast {
	id: string;
	message: string;
	level: "info" | "warning" | "error";
}

export interface UseAgentSessionOptions {
	token: string;
	baseUrl?: string;
}

export interface UseAgentSession {
	session: SessionUiState;
	status: ConnectionStatus;
	/** Send a prompt (the agent queues it automatically when already streaming). */
	sendPrompt: (text: string, images?: ImageContent[]) => void;
	abort: () => void;
	newSession: () => void;
	compact: () => void;
	setModel: (model: Model<any>) => void;
	cycleThinkingLevel: () => void;
	/** Lazily fetch and cache the available models. */
	loadModels: () => Promise<Model<any>[]>;
	models: Model<any>[] | null;
	/** Head of the blocking extension-UI dialog queue, if any. */
	pendingRequest: BlockingExtensionRequest | null;
	resolveRequest: (response: RpcExtensionUIResponse) => void;
	toasts: Toast[];
	dismissToast: (id: string) => void;
	/** Text an extension asked to inject into the composer; consumed by the UI. */
	injectedText: string | null;
	clearInjectedText: () => void;
}

let toastCounter = 0;

export function useAgentSession(options: UseAgentSessionOptions): UseAgentSession {
	const { token, baseUrl } = options;
	const [session, dispatch] = useReducer(reduceSession, undefined, initialSessionState);
	const [status, setStatus] = useState<ConnectionStatus>("connecting");
	const [models, setModels] = useState<Model<any>[] | null>(null);
	const [requests, setRequests] = useState<BlockingExtensionRequest[]>([]);
	const [toasts, setToasts] = useState<Toast[]>([]);
	const [injectedText, setInjectedText] = useState<string | null>(null);
	const clientRef = useRef<WebAgentClient | null>(null);

	const handleExtensionRequest = useCallback((request: RpcExtensionUIRequest) => {
		switch (request.method) {
			case "select":
			case "confirm":
			case "input":
			case "editor":
				setRequests((prev) => [...prev, request]);
				break;
			case "notify":
				toastCounter += 1;
				setToasts((prev) => [
					...prev,
					{ id: `toast-${toastCounter}`, message: request.message, level: request.notifyType ?? "info" },
				]);
				break;
			case "setTitle":
				if (typeof document !== "undefined") document.title = request.title;
				break;
			case "set_editor_text":
				setInjectedText(request.text);
				break;
			default:
				// setStatus / setWidget / setHeader have no web representation yet.
				break;
		}
	}, []);

	const handleEvent = useCallback(
		(event: WebServerEvent) => {
			dispatch(event);
			if (event.type === "extension_ui_request") {
				handleExtensionRequest(event);
			}
		},
		[handleExtensionRequest],
	);

	useEffect(() => {
		const client = new WebAgentClient({ token, baseUrl, onEvent: handleEvent, onStatusChange: setStatus });
		clientRef.current = client;
		client.connect();
		return () => {
			client.close();
			clientRef.current = null;
		};
	}, [token, baseUrl, handleEvent]);

	const run = useCallback((action: (client: WebAgentClient) => Promise<unknown>) => {
		const client = clientRef.current;
		if (!client) return;
		void action(client).catch((error: unknown) => {
			toastCounter += 1;
			const message = error instanceof Error ? error.message : String(error);
			setToasts((prev) => [...prev, { id: `toast-${toastCounter}`, message, level: "error" }]);
		});
	}, []);

	const sendPrompt = useCallback(
		(text: string, images?: ImageContent[]) => run((client) => client.prompt(text, images)),
		[run],
	);
	const abort = useCallback(() => run((client) => client.abort()), [run]);
	const newSession = useCallback(() => run((client) => client.newSession()), [run]);
	const compact = useCallback(() => run((client) => client.compact()), [run]);
	const setModel = useCallback((model: Model<any>) => run((client) => client.setModel(model)), [run]);
	const cycleThinkingLevel = useCallback(() => run((client) => client.cycleThinkingLevel()), [run]);

	const loadModels = useCallback(async () => {
		const client = clientRef.current;
		if (!client) return [];
		const fetched = await client.getAvailableModels();
		setModels(fetched);
		return fetched;
	}, []);

	const resolveRequest = useCallback((response: RpcExtensionUIResponse) => {
		setRequests((prev) => prev.filter((request) => request.id !== response.id));
		const client = clientRef.current;
		if (client) void client.respondExtensionUI(response);
	}, []);

	const dismissToast = useCallback((id: string) => {
		setToasts((prev) => prev.filter((toast) => toast.id !== id));
	}, []);

	const clearInjectedText = useCallback(() => setInjectedText(null), []);

	return useMemo(
		() => ({
			session,
			status,
			sendPrompt,
			abort,
			newSession,
			compact,
			setModel,
			cycleThinkingLevel,
			loadModels,
			models,
			pendingRequest: requests[0] ?? null,
			resolveRequest,
			toasts,
			dismissToast,
			injectedText,
			clearInjectedText,
		}),
		[
			session,
			status,
			sendPrompt,
			abort,
			newSession,
			compact,
			setModel,
			cycleThinkingLevel,
			loadModels,
			models,
			requests,
			resolveRequest,
			toasts,
			dismissToast,
			injectedText,
			clearInjectedText,
		],
	);
}
