/**
 * Top bar: branding, working directory, connection status, model picker, and
 * new-session control.
 */

import type { Model } from "@earendil-works/pi-ai";
import { type ConnectionStatus } from "../web-agent-client.ts";
import { modelLabel, shortenPath } from "../utils/format.ts";
import { ChevronIcon, PlusIcon } from "./icons.tsx";

export interface HeaderProps {
	cwd?: string;
	version?: string;
	model: Model<any> | undefined;
	thinkingLevel: string;
	status: ConnectionStatus;
	onOpenModels: () => void;
	onNewSession: () => void;
}

export function Header({ cwd, version, model, thinkingLevel, status, onOpenModels, onNewSession }: HeaderProps) {
	return (
		<header className="header">
			<div className="header-left">
				<span className="brand">pi</span>
				{version && <span className="version">v{version}</span>}
				{cwd && <span className="cwd" title={cwd}>{shortenPath(cwd, 3)}</span>}
			</div>
			<div className="header-right">
				<span className={`status status-${status}`} title={`Connection: ${status}`}>
					<span className="status-dot" />
					{status}
				</span>
				<button type="button" className="model-button" onClick={onOpenModels}>
					<span className="model-name">{modelLabel(model)}</span>
					{thinkingLevel !== "off" && <span className="thinking-pill">{thinkingLevel}</span>}
					<ChevronIcon />
				</button>
				<button type="button" className="icon-button" onClick={onNewSession} title="New session">
					<PlusIcon />
				</button>
			</div>
		</header>
	);
}
