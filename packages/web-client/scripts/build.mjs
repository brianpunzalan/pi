/**
 * Bundle the web client (src) into dist with esbuild.
 *
 * The bundle is what `@earendil-works/pi-web-server` serves. Types are erased
 * during bundling, so this only requires the sibling `@earendil-works/pi-web-ui`
 * package build to have run (esbuild resolves it from node_modules).
 */

import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const srcDir = join(packageDir, "src");
const outDir = join(packageDir, "dist");

mkdirSync(outDir, { recursive: true });

await build({
	entryPoints: [join(srcDir, "main.tsx"), join(srcDir, "app.css")],
	bundle: true,
	platform: "browser",
	format: "esm",
	target: "es2022",
	minify: true,
	sourcemap: true,
	jsx: "automatic",
	outdir: outDir,
	entryNames: "[name]",
	logLevel: "warning",
});

copyFileSync(join(srcDir, "index.html"), join(outDir, "index.html"));
