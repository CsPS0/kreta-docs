import { REAL_ACCOUNT_MARKER } from "./marker.ts";

// a side effect, so a bundler that pulls in this module cannot drop the marker
(globalThis as Record<string, unknown>)[REAL_ACCOUNT_MARKER] = true;

export { REAL_ACCOUNT_MARKER };
