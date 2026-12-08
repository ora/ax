import { platformBase } from "../api/platform-origins";
import { type AxClient, createSetsClient, type SetsClientOptions } from "../api/sets.js";
import { type PlatformFeature, RUNS_FEATURE } from "../auth/platform-features.js";

// What every `run` subcommand is handed: the client the invoking CLI's connection makes (absent for
// ax itself, whose commands resolve their own credential), and the platform origin.

export type RunConnection = (feature: PlatformFeature) => Omit<SetsClientOptions, "signal">;

export interface RunCliContext {
	/** The client every call signs with, when the invoking CLI hands in its own connection. */
	makeClient?: (signal?: AbortSignal) => AxClient;
	/** The platform origin a schema is served from. Needs no credential. */
	origin(): string;
}

/** The connection's platform, else ax's own. A connection may resolve its credential as it is asked; a schema needs none. */
function originOf(connection: RunConnection): string {
	try {
		return connection(RUNS_FEATURE).base.replace(/\/+$/, "");
	} catch {
		return platformBase();
	}
}

export function runCliContext(connection?: RunConnection): RunCliContext {
	if (!connection) return { origin: () => platformBase() };
	return {
		makeClient: (signal) => createSetsClient({ ...connection(RUNS_FEATURE), signal }),
		origin: () => originOf(connection),
	};
}
