/**
 * Transient notifications surfaced from extensions and client errors.
 */

import { useEffect } from "react";
import type { Toast } from "../hooks/use-agent-session.ts";

export interface ToastsProps {
	toasts: Toast[];
	onDismiss: (id: string) => void;
}

const AUTO_DISMISS_MS = 6000;

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
	useEffect(() => {
		const timer = setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
		return () => clearTimeout(timer);
	}, [toast.id, onDismiss]);

	return (
		<button type="button" className={`toast toast-${toast.level}`} onClick={() => onDismiss(toast.id)}>
			{toast.message}
		</button>
	);
}

export function Toasts({ toasts, onDismiss }: ToastsProps) {
	if (toasts.length === 0) return null;
	return (
		<div className="toasts">
			{toasts.map((toast) => (
				<ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
			))}
		</div>
	);
}
