/**
 * Top-level chat application. Wires the agent session hook to the layout:
 * header, transcript, status strip, composer, and the model/extension modals.
 */

import { useEffect, useState } from "react";
import { useAgentSession } from "../hooks/use-agent-session.ts";
import { Composer } from "./Composer.tsx";
import { ExtensionDialog } from "./ExtensionDialog.tsx";
import { Header } from "./Header.tsx";
import { MessageList } from "./MessageList.tsx";
import { ModelSelector } from "./ModelSelector.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { Toasts } from "./Toasts.tsx";

export interface ChatAppProps {
	token: string;
	baseUrl?: string;
}

export function ChatApp({ token, baseUrl }: ChatAppProps) {
	const agent = useAgentSession({ token, baseUrl });
	const [modelsOpen, setModelsOpen] = useState(false);
	const { session } = agent;

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && session.isStreaming) {
				agent.abort();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [agent, session.isStreaming]);

	return (
		<div className="app">
			<Header
				cwd={session.cwd}
				version={session.version}
				model={session.state?.model}
				thinkingLevel={session.state?.thinkingLevel ?? "off"}
				status={agent.status}
				onOpenModels={() => setModelsOpen(true)}
				onNewSession={agent.newSession}
			/>
			<MessageList session={session} />
			<div className="composer-area">
				<StatusBar session={session} />
				<Composer
					onSubmit={agent.sendPrompt}
					onAbort={agent.abort}
					isStreaming={session.isStreaming}
					disabled={agent.status === "closed"}
					injectedText={agent.injectedText}
					onInjectedConsumed={agent.clearInjectedText}
				/>
			</div>
			<ModelSelector
				open={modelsOpen}
				onClose={() => setModelsOpen(false)}
				current={session.state?.model}
				models={agent.models}
				loadModels={agent.loadModels}
				onSelect={agent.setModel}
			/>
			<ExtensionDialog request={agent.pendingRequest} onResolve={agent.resolveRequest} />
			<Toasts toasts={agent.toasts} onDismiss={agent.dismissToast} />
		</div>
	);
}
