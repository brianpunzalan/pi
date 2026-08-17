/**
 * @earendil-works/pi-web-ui
 *
 * React components and a browser client for driving the pi coding agent over the
 * web wire protocol. The deployable app lives in `@earendil-works/pi-web-client`
 * (a thin shell around {@link ChatApp}); the server in `@earendil-works/pi-web-server`.
 */

export { ChatApp, type ChatAppProps } from "./components/ChatApp.tsx";
export { Composer, type ComposerProps } from "./components/Composer.tsx";
export { DiffView, type DiffViewProps } from "./components/DiffView.tsx";
export { ExtensionDialog, type ExtensionDialogProps } from "./components/ExtensionDialog.tsx";
export { Header, type HeaderProps } from "./components/Header.tsx";
export { Markdown, type MarkdownProps } from "./components/Markdown.tsx";
export { MessageList, type MessageListProps } from "./components/MessageList.tsx";
export { MessageView, type MessageViewProps } from "./components/MessageView.tsx";
export { ModelSelector, type ModelSelectorProps } from "./components/ModelSelector.tsx";
export { StatusBar, type StatusBarProps } from "./components/StatusBar.tsx";
export { ThinkingView, type ThinkingViewProps } from "./components/ThinkingView.tsx";
export { Toasts, type ToastsProps } from "./components/Toasts.tsx";
export { ToolCallView, type ToolCallViewProps } from "./components/ToolCallView.tsx";
export {
	type BlockingExtensionRequest,
	type Toast,
	type UseAgentSession,
	type UseAgentSessionOptions,
	useAgentSession,
} from "./hooks/use-agent-session.ts";
export type {
	AgentSessionEvent,
	RpcCommand,
	RpcExtensionUIRequest,
	RpcExtensionUIResponse,
	RpcResponse,
	RpcSessionState,
	RpcSlashCommand,
	WebSnapshotEvent,
} from "./protocol.ts";
export {
	type ExtensionErrorEvent,
	isExtensionUIRequest,
	isResponseEvent,
	isSnapshotEvent,
	type WebServerEvent,
} from "./protocol.ts";
export {
	initialSessionState,
	type RunningTool,
	reduceSession,
	type SessionUiState,
} from "./session-state.ts";
export { modelLabel, shortenPath, toolSummary } from "./utils/format.ts";
export { renderMarkdown } from "./utils/markdown.ts";
export {
	type ConnectionStatus,
	WebAgentClient,
	type WebAgentClientOptions,
} from "./web-agent-client.ts";
