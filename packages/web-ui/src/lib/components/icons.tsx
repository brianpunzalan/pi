/**
 * Minimal inline icon set (no runtime icon dependency).
 */

import type { SVGProps } from "react";

function Icon(props: SVGProps<SVGSVGElement> & { children: React.ReactNode }) {
	const { children, ...rest } = props;
	return (
		<svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			{...rest}
		>
			{children}
		</svg>
	);
}

export const SendIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="M22 2 11 13" />
		<path d="M22 2 15 22l-4-9-9-4 20-7z" />
	</Icon>
);

export const StopIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<rect x="6" y="6" width="12" height="12" rx="1" />
	</Icon>
);

export const PlusIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="M12 5v14M5 12h14" />
	</Icon>
);

export const ChevronIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="m6 9 6 6 6-6" />
	</Icon>
);

export const TerminalIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="m4 17 6-6-6-6" />
		<path d="M12 19h8" />
	</Icon>
);

export const FileIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
		<path d="M14 2v6h6" />
	</Icon>
);

export const BrainIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="M12 5a3 3 0 1 0-5.997.142 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
		<path d="M12 5a3 3 0 1 1 5.997.142 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
	</Icon>
);

export const WrenchIcon = (props: SVGProps<SVGSVGElement>) => (
	<Icon {...props}>
		<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2 2.8-2.8z" />
	</Icon>
);
