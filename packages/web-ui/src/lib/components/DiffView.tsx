/**
 * Renders a unified diff string with per-line coloring.
 */

export interface DiffViewProps {
	diff: string;
}

function lineClass(line: string): string {
	if (line.startsWith("@@")) return "diff-line diff-hunk";
	if (line.startsWith("+")) return "diff-line diff-add";
	if (line.startsWith("-")) return "diff-line diff-del";
	return "diff-line";
}

export function DiffView({ diff }: DiffViewProps) {
	const lines = diff.replace(/\n$/, "").split("\n");
	return (
		<pre className="diff">
			{lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: diff lines are positional and static.
				<span key={index} className={lineClass(line)}>
					{line || " "}
				</span>
			))}
		</pre>
	);
}
