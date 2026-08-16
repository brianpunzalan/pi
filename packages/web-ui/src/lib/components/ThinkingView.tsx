/**
 * Collapsible reasoning block for assistant thinking content.
 */

import type { ThinkingContent } from "@earendil-works/pi-ai";
import { useState } from "react";
import { BrainIcon, ChevronIcon } from "./icons.tsx";

export interface ThinkingViewProps {
	thinking: ThinkingContent;
	/** Expanded by default while the assistant is still streaming. */
	defaultOpen?: boolean;
}

export function ThinkingView({ thinking, defaultOpen = false }: ThinkingViewProps) {
	const [open, setOpen] = useState(defaultOpen);
	if (thinking.redacted) {
		return <div className="thinking thinking-redacted">Reasoning redacted by the provider.</div>;
	}
	return (
		<div className={`thinking ${open ? "open" : ""}`}>
			<button type="button" className="thinking-toggle" onClick={() => setOpen((value) => !value)}>
				<BrainIcon className="thinking-icon" />
				<span>Reasoning</span>
				<ChevronIcon className={`chevron ${open ? "rotated" : ""}`} />
			</button>
			{open && <div className="thinking-body">{thinking.thinking}</div>}
		</div>
	);
}
