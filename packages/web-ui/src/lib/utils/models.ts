/**
 * Local model identity check.
 *
 * Avoids importing the runtime `modelsAreEqual` from `@earendil-works/pi-ai`,
 * which would pull the Node-only AI package into the browser bundle.
 */

import type { Model } from "@earendil-works/pi-ai";

export function modelsAreEqualLoose(a: Model<any> | undefined, b: Model<any> | undefined): boolean {
	if (!a || !b) return false;
	return a.provider === b.provider && a.id === b.id && a.baseUrl === b.baseUrl;
}
