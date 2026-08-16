/**
 * Modal model picker with fuzzy-ish substring search, grouped by provider.
 */

import type { Model } from "@earendil-works/pi-ai";
import { useEffect, useMemo, useState } from "react";
import { modelsAreEqualLoose } from "../utils/models.ts";

export interface ModelSelectorProps {
	open: boolean;
	onClose: () => void;
	current: Model<any> | undefined;
	models: Model<any>[] | null;
	loadModels: () => Promise<Model<any>[]>;
	onSelect: (model: Model<any>) => void;
}

export function ModelSelector({ open, onClose, current, models, loadModels, onSelect }: ModelSelectorProps) {
	const [query, setQuery] = useState("");
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (open && models === null) {
			setLoading(true);
			loadModels().finally(() => setLoading(false));
		}
	}, [open, models, loadModels]);

	const filtered = useMemo(() => {
		const list = models ?? [];
		const needle = query.trim().toLowerCase();
		if (!needle) return list;
		return list.filter((model) =>
			`${model.provider} ${model.name} ${model.id}`.toLowerCase().includes(needle),
		);
	}, [models, query]);

	if (!open) return null;

	return (
		<div
			className="overlay"
			onClick={onClose}
			onKeyDown={(event) => event.key === "Escape" && onClose()}
			role="presentation"
		>
			<div className="dialog model-dialog" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal>
				<input
					type="text"
					className="dialog-search"
					autoFocus
					placeholder="Search models…"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<div className="model-list">
					{loading && <div className="dialog-empty">Loading models…</div>}
					{!loading && filtered.length === 0 && <div className="dialog-empty">No models found.</div>}
					{filtered.map((model) => {
						const active = modelsAreEqualLoose(model, current);
						return (
							<button
								type="button"
								key={`${model.provider}/${model.id}`}
								className={`model-row ${active ? "active" : ""}`}
								onClick={() => {
									onSelect(model);
									onClose();
								}}
							>
								<span className="model-row-name">{model.name}</span>
								<span className="model-row-meta">
									{model.provider}
									{model.reasoning ? " · reasoning" : ""}
								</span>
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}
