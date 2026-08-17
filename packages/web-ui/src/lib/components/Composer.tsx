/**
 * Message composer: auto-growing textarea, Enter to send, Shift+Enter for a
 * newline, and a send/stop button that reflects the streaming state.
 */

import { useEffect, useRef, useState } from "react";
import { SendIcon, StopIcon } from "./icons.tsx";

export interface ComposerProps {
	onSubmit: (text: string) => void;
	onAbort: () => void;
	isStreaming: boolean;
	disabled?: boolean;
	/** Text injected by an extension; prefilled into the textarea when set. */
	injectedText?: string | null;
	onInjectedConsumed?: () => void;
}

const MAX_TEXTAREA_HEIGHT = 240;

export function Composer({
	onSubmit,
	onAbort,
	isStreaming,
	disabled,
	injectedText,
	onInjectedConsumed,
}: ComposerProps) {
	const [value, setValue] = useState("");
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const resize = () => {
		const textarea = textareaRef.current;
		if (!textarea) return;
		textarea.style.height = "auto";
		textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
	};

	useEffect(resize, [value]);

	useEffect(() => {
		if (injectedText != null) {
			setValue((current) => (current ? `${current}\n${injectedText}` : injectedText));
			onInjectedConsumed?.();
			textareaRef.current?.focus();
		}
	}, [injectedText, onInjectedConsumed]);

	const submit = () => {
		const trimmed = value.trim();
		if (!trimmed) return;
		onSubmit(trimmed);
		setValue("");
	};

	return (
		<div className="composer">
			<textarea
				ref={textareaRef}
				className="composer-input"
				value={value}
				placeholder={isStreaming ? "Steer the agent…" : "Message pi…"}
				rows={1}
				disabled={disabled}
				onChange={(event) => setValue(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
						event.preventDefault();
						submit();
					}
				}}
			/>
			{isStreaming ? (
				<button type="button" className="composer-button stop" onClick={onAbort} title="Stop (Esc)">
					<StopIcon />
				</button>
			) : (
				<button
					type="button"
					className="composer-button send"
					onClick={submit}
					disabled={disabled || value.trim().length === 0}
					title="Send (Enter)"
				>
					<SendIcon />
				</button>
			)}
		</div>
	);
}
