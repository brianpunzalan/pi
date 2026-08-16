/**
 * Thin status strip above the composer: streaming / compaction / retry state,
 * queued message counts, and a hint for keyboard shortcuts.
 */

import type { SessionUiState } from "../session-state.ts";

export interface StatusBarProps {
	session: SessionUiState;
}

export function StatusBar({ session }: StatusBarProps) {
	const queued = session.queue.steering.length + session.queue.followUp.length;
	return (
		<div className="status-bar">
			<div className="status-bar-left">
				{session.isCompacting && <span className="badge badge-info">Compacting context…</span>}
				{session.retry && (
					<span className="badge badge-warn">
						Retrying ({session.retry.attempt}/{session.retry.maxAttempts}) — {session.retry.errorMessage}
					</span>
				)}
				{!session.isCompacting && !session.retry && session.isStreaming && (
					<span className="badge badge-info">Working…</span>
				)}
				{queued > 0 && <span className="badge">{queued} queued</span>}
			</div>
			<div className="status-bar-right">
				<span className="hint">Enter to send · Shift+Enter for newline · Esc to stop</span>
			</div>
		</div>
	);
}
